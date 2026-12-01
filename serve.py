#!/usr/bin/env python3
"""
Twofold local server + iCloud Calendar bridge.

    python3 serve.py            # http://localhost:8000
    python3 serve.py --lan      # also reachable from your phone on the same Wi-Fi
    python3 serve.py --mock     # fake calendar in memory, to try the feature without iCloud

Serves the app's files, and under /api/cal/ talks CalDAV to iCloud using an
app-specific password (https://appleid.apple.com → Sign-In and Security → App-Specific Passwords).
The password is kept in ~/.twofold/icloud.json (readable only by you). The /api/ routes only
answer requests from this Mac itself, never from other devices on the network.

Python 3.9+ standard library only.
"""
import argparse
import base64
import datetime as dt
import http.server
import json
import os
import re
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.abspath(__file__))
CONF_DIR = os.path.join(os.path.expanduser('~'), '.twofold')
CONF = os.path.join(CONF_DIR, 'icloud.json')
ICLOUD = 'https://caldav.icloud.com/'
NS = {'d': 'DAV:', 'c': 'urn:ietf:params:xml:ns:caldav', 'cs': 'http://calendarserver.org/ns/', 'a': 'http://apple.com/ns/ical/'}
TWOFOLD_CAL_NAME = 'Twofold'


# ---------------------------------------------------------------- time zone

def local_tz_name():
    if os.environ.get('TZ') and '/' in os.environ['TZ']:
        return os.environ['TZ'].lstrip(':')
    try:
        p = os.path.realpath('/etc/localtime')
        if 'zoneinfo/' in p:
            return p.split('zoneinfo/', 1)[1]
    except OSError:
        pass
    return 'UTC'


TZNAME = local_tz_name()
try:
    LOCAL = ZoneInfo(TZNAME)
except Exception:
    TZNAME, LOCAL = 'UTC', ZoneInfo('UTC')


def vtimezone():
    """A VTIMEZONE for the local zone, derived from next year's transitions (so a zone that
    stops changing clocks — e.g. a province moving to permanent time — comes out as a fixed offset)."""
    year = dt.datetime.now().year + 1
    utc = dt.timezone.utc
    t = dt.datetime(year, 1, 1, tzinfo=utc)
    prev = t.astimezone(LOCAL).utcoffset()
    trans = []
    for h in range(1, 24 * 366):
        cur_t = t + dt.timedelta(hours=h)
        off = cur_t.astimezone(LOCAL).utcoffset()
        if off != prev:
            trans.append((cur_t, prev, off, cur_t.astimezone(LOCAL).tzname()))
            prev = off
    fmt_off = lambda o: ('+' if o >= dt.timedelta(0) else '-') + '%02d%02d' % divmod(abs(int(o.total_seconds())) // 60, 60)
    lines = ['BEGIN:VTIMEZONE', 'TZID:' + TZNAME]
    if len(trans) == 1:  # odd year: keep only the offset that ends up in force
        t = trans[0][0]
        trans = []
    if not trans:
        off = t.astimezone(LOCAL).utcoffset()
        lines += ['BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:' + fmt_off(off), 'TZOFFSETTO:' + fmt_off(off),
                  'TZNAME:' + (t.astimezone(LOCAL).tzname() or TZNAME), 'END:STANDARD']
    for when, before, after, name in trans[:2]:
        wall = (when + before).replace(tzinfo=None)  # local wall time just before the change
        days_in_month = (dt.date(wall.year + (wall.month == 12), wall.month % 12 + 1, 1) - dt.timedelta(days=1)).day
        nth = (wall.day - 1) // 7 + 1
        if wall.day + 7 > days_in_month:
            nth = -1
        wd = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'][wall.weekday()]
        kind = 'DAYLIGHT' if after > before else 'STANDARD'
        lines += ['BEGIN:' + kind, 'DTSTART:1970%02d%02dT%02d%02d00' % (wall.month, min(wall.day, 28), wall.hour, wall.minute),
                  'RRULE:FREQ=YEARLY;BYMONTH=%d;BYDAY=%d%s' % (wall.month, nth, wd),
                  'TZOFFSETFROM:' + fmt_off(before), 'TZOFFSETTO:' + fmt_off(after), 'TZNAME:' + (name or kind), 'END:' + kind]
    lines.append('END:VTIMEZONE')
    return lines


# ---------------------------------------------------------------- iCalendar parsing

def unfold(text):
    out = []
    for raw in text.replace('\r\n', '\n').replace('\r', '\n').split('\n'):
        if raw[:1] in (' ', '\t') and out:
            out[-1] += raw[1:]
        elif raw:
            out.append(raw)
    return out


def parse_line(line):
    # NAME;P1=V1;P2="a:b":VALUE  (colons inside quotes belong to params)
    i, q = 0, False
    while i < len(line):
        ch = line[i]
        if ch == '"':
            q = not q
        elif ch == ':' and not q:
            break
        i += 1
    head, value = line[:i], line[i + 1:]
    parts = re.findall(r'(?:[^;"]|"[^"]*")+', head)
    name = parts[0].upper()
    params = {}
    for p in parts[1:]:
        if '=' in p:
            k, v = p.split('=', 1)
            params[k.upper()] = v.strip('"')
    return name, params, value


def parse_ics(text):
    """Returns the root component: {'name', 'props': [(name, params, value)], 'subs': [...]}."""
    root = {'name': 'ROOT', 'props': [], 'subs': []}
    stack = [root]
    for line in unfold(text):
        name, params, value = parse_line(line)
        if name == 'BEGIN':
            comp = {'name': value.upper(), 'props': [], 'subs': []}
            stack[-1]['subs'].append(comp)
            stack.append(comp)
        elif name == 'END':
            if len(stack) > 1:
                stack.pop()
        else:
            stack[-1]['props'].append((name, params, value))
    return root


def prop(comp, name):
    for n, p, v in comp['props']:
        if n == name:
            return p, v
    return None, None


def props(comp, name):
    return [(p, v) for n, p, v in comp['props'] if n == name]


def unescape(v):
    return re.sub(r'\\([nN\\;,])', lambda m: '\n' if m.group(1) in 'nN' else m.group(1), v or '')


def escape(v):
    return (v or '').replace('\\', '\\\\').replace(';', '\\;').replace(',', '\\,').replace('\n', '\\n')


def to_local(params, value):
    """(datetime-naive-local or date, is_all_day)."""
    value = value.strip()
    if params.get('VALUE') == 'DATE' or re.fullmatch(r'\d{8}', value):
        return dt.datetime.strptime(value[:8], '%Y%m%d').date(), True
    utc = value.endswith('Z')
    v = dt.datetime.strptime(value.rstrip('Z')[:15], '%Y%m%dT%H%M%S')
    if utc:
        return v.replace(tzinfo=dt.timezone.utc).astimezone(LOCAL).replace(tzinfo=None), False
    tzid = params.get('TZID')
    if tzid:
        try:
            return v.replace(tzinfo=ZoneInfo(tzid)).astimezone(LOCAL).replace(tzinfo=None), False
        except Exception:
            pass  # unknown zone name (e.g. from Outlook): treat as local wall time
    return v, False


def parse_duration(s):
    m = re.fullmatch(r'([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?', s.strip())
    if not m:
        return dt.timedelta(0)
    sign = -1 if m.group(1) == '-' else 1
    w, d, h, mi, se = (int(x or 0) for x in m.groups()[1:])
    return sign * dt.timedelta(weeks=w, days=d, hours=h, minutes=mi, seconds=se)


WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']  # index = JS getDay()


def parse_rrule(v):
    r = {}
    for part in v.split(';'):
        if '=' in part:
            k, x = part.split('=', 1)
            r[k.upper()] = x
    return r


def occurrences(start, rr, exdates, win_from, win_to, limit=2000):
    """Expand a recurrence (local naive datetimes). Covers DAILY/WEEKLY/MONTHLY/YEARLY with
    INTERVAL, BYDAY (incl. 2MO / -1FR for monthly), BYMONTHDAY, BYMONTH, COUNT, UNTIL."""
    freq = rr.get('FREQ', 'DAILY')
    interval = int(rr.get('INTERVAL', '1') or 1)
    count = int(rr['COUNT']) if 'COUNT' in rr else None
    until = None
    if 'UNTIL' in rr:
        u, allday = to_local({}, rr['UNTIL'])
        until = u if allday else u.date()
    byday = [x for x in rr.get('BYDAY', '').split(',') if x]
    bymd = [int(x) for x in rr.get('BYMONTHDAY', '').split(',') if x]
    bymonth = [int(x) for x in rr.get('BYMONTH', '').split(',') if x]
    d0 = start.date()
    out, n = [], 0
    day = d0
    end_day = min(win_to, until) if until else win_to
    while day <= end_day and n < (count or 10 ** 9) and len(out) < limit:
        ok = False
        js_wd = (day.weekday() + 1) % 7
        if freq == 'DAILY':
            ok = (day - d0).days % interval == 0
        elif freq == 'WEEKLY':
            wk = ((day - d0).days + d0.weekday()) // 7  # weeks since the start's Monday
            days = [WD.index(x[-2:]) for x in byday] or [(d0.weekday() + 1) % 7]
            ok = wk % interval == 0 and js_wd in days
        elif freq == 'MONTHLY':
            months = (day.year - d0.year) * 12 + day.month - d0.month
            if months % interval == 0:
                if bymd:
                    dim = (dt.date(day.year + (day.month == 12), day.month % 12 + 1, 1) - dt.timedelta(days=1)).day
                    ok = any(day.day == (x if x > 0 else dim + 1 + x) for x in bymd)
                elif byday:
                    dim = (dt.date(day.year + (day.month == 12), day.month % 12 + 1, 1) - dt.timedelta(days=1)).day
                    for b in byday:
                        m = re.fullmatch(r'([+-]?\d+)?(\w\w)', b)
                        if not m or WD.index(m.group(2)) != js_wd:
                            continue
                        k = int(m.group(1)) if m.group(1) else 0
                        nth, last = (day.day - 1) // 7 + 1, (dim - day.day) // 7 + 1
                        if k == 0 or k == nth or (k < 0 and -k == last):
                            ok = True
                else:
                    ok = day.day == d0.day
        elif freq == 'YEARLY':
            if (day.year - d0.year) % interval == 0:
                ok = (day.month in bymonth if bymonth else day.month == d0.month) and day.day == d0.day
        if ok and day >= d0:
            n += 1
            if day >= win_from and day.isoformat() not in exdates:
                out.append(day)
        day += dt.timedelta(days=1)
    return out


def simple_weekly(rr):
    """If the rule is 'every week on these days' (or every day), return JS weekday numbers."""
    if int(rr.get('INTERVAL', '1') or 1) != 1:
        return None
    if set(rr) - {'FREQ', 'BYDAY', 'UNTIL', 'COUNT', 'INTERVAL', 'WKST'}:
        return None
    if rr.get('FREQ') == 'DAILY' and 'BYDAY' not in rr:
        return list(range(7))
    if rr.get('FREQ') == 'WEEKLY':
        days = rr.get('BYDAY', '')
        if days and any(not re.fullmatch(r'\w\w', x) for x in days.split(',')):
            return None
        return [WD.index(x) for x in days.split(',')] if days else []
    return None


def hm(t):
    return '%02d:%02d' % (t.hour, t.minute)


def events_from_resource(ics, href, etag, cal_url, win_from, win_to):
    """Normalise one calendar object resource into Twofold-shaped events."""
    root = parse_ics(ics)
    vevents = [c for cal in root['subs'] if cal['name'] == 'VCALENDAR' for c in cal['subs'] if c['name'] == 'VEVENT']
    masters = [v for v in vevents if prop(v, 'RECURRENCE-ID')[1] is None]
    overrides = [v for v in vevents if prop(v, 'RECURRENCE-ID')[1] is not None]
    out = []

    def base(v):
        _, uid = prop(v, 'UID')
        sp, sv = prop(v, 'DTSTART')
        if sv is None:
            return None
        start, allday = to_local(sp, sv)
        ep, evv = prop(v, 'DTEND')
        if evv:
            end, _ = to_local(ep, evv)
        else:
            _, dur = prop(v, 'DURATION')
            end = start + (parse_duration(dur) if dur else (dt.timedelta(days=1) if allday else dt.timedelta(0)))
        _, lm = prop(v, 'LAST-MODIFIED')
        lmod = 0
        if lm:
            try:
                lmod = int(dt.datetime.strptime(lm.rstrip('Z')[:15], '%Y%m%dT%H%M%S').replace(tzinfo=dt.timezone.utc).timestamp() * 1000)
            except ValueError:
                pass
        _, status = prop(v, 'STATUS')
        return {
            'uid': uid, 'href': href, 'etag': etag, 'cal': cal_url,
            'title': unescape(prop(v, 'SUMMARY')[1] or '(無標題)'),
            'allDay': allday, 'startDT': start, 'endDT': end, 'lastMod': lmod,
            'cancelled': (status or '').upper() == 'CANCELLED',
            'twofoldId': prop(v, 'X-TWOFOLD-ID')[1], 'twofoldCat': prop(v, 'X-TWOFOLD-CAT')[1],
        }

    def shape(b, date, key, extra):
        e = {k: b[k] for k in ('uid', 'href', 'etag', 'cal', 'title', 'allDay', 'lastMod', 'twofoldId', 'twofoldCat')}
        e.update({'key': key, 'date': date.isoformat()})
        if not b['allDay']:
            s, en = b['startDT'], b['endDT']
            e['start'] = hm(s)
            multi = en.date() > s.date()
            e['end'] = '23:59' if multi else hm(en if en > s else s + dt.timedelta(minutes=15))
            if multi:
                e['readonly'] = True
        e.update(extra)
        return e

    for m in masters:
        b = base(m)
        if not b or b['cancelled']:
            continue
        _, rrv = prop(m, 'RRULE')
        exd = set()
        for p, v in props(m, 'EXDATE'):
            for x in v.split(','):
                if x.strip():
                    d_, _ = to_local(p, x)
                    exd.add((d_ if isinstance(d_, dt.date) and not isinstance(d_, dt.datetime) else d_.date()).isoformat())
        rid_dates = set()
        for o in overrides:
            if prop(o, 'UID')[1] == b['uid']:
                rp, rv = prop(o, 'RECURRENCE-ID')
                r_, _ = to_local(rp, rv)
                rid_dates.add((r_.date() if isinstance(r_, dt.datetime) else r_).isoformat())
        sdt = b['startDT'] if isinstance(b['startDT'], dt.datetime) else dt.datetime.combine(b['startDT'], dt.time())
        if not rrv:
            edate = b['endDT'].date() if isinstance(b['endDT'], dt.datetime) else b['endDT']
            if sdt.date() > win_to or max(edate, sdt.date()) < win_from:
                continue
            out.append(shape(b, sdt.date(), b['uid'], {}))
            continue
        rr = parse_rrule(rrv)
        days = simple_weekly(rr)
        if days is not None and not b['allDay']:
            until = None
            if 'UNTIL' in rr:
                u, allday_u = to_local({}, rr['UNTIL'])
                until = (u if allday_u else u.date()).isoformat()
            if 'COUNT' in rr:
                occ = occurrences(sdt, rr, set(), sdt.date(), sdt.date() + dt.timedelta(days=3660))
                until = occ[-1].isoformat() if occ else sdt.date().isoformat()
            if not days:
                days = [(sdt.weekday() + 1) % 7]
            out.append(shape(b, sdt.date(), b['uid'], {'days': sorted(days), 'until': until, 'skip': sorted(exd | rid_dates)}))
        else:
            # Anything fancier is imported as single read-only instances inside the window.
            for d_ in occurrences(sdt, rr, exd | rid_dates, win_from, win_to):
                bb = dict(b)
                delta = d_ - sdt.date()
                bb['startDT'] = b['startDT'] + delta
                bb['endDT'] = b['endDT'] + delta
                out.append(shape(bb, d_, b['uid'] + '@' + d_.isoformat(), {'readonly': True}))
    for o in overrides:
        b = base(o)
        if not b or b['cancelled']:
            continue
        rp, rv = prop(o, 'RECURRENCE-ID')
        r_, _ = to_local(rp, rv)
        rd = (r_.date() if isinstance(r_, dt.datetime) else r_).isoformat()
        sd = b['startDT'].date() if isinstance(b['startDT'], dt.datetime) else b['startDT']
        if win_from <= sd <= win_to:
            out.append(shape(b, sd, b['uid'] + '#' + rd, {'readonly': True}))
    return out


# ---------------------------------------------------------------- iCalendar writing

def fold(line):
    out, cur = [], ''
    for ch in line:
        if len((cur + ch).encode('utf-8')) > 74:
            out.append(cur)
            cur = ' ' + ch
        else:
            cur += ch
    out.append(cur)
    return '\r\n'.join(out)


def stamp():
    return dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')


def local_dt(date, hhmm):
    return date.replace('-', '') + 'T' + hhmm.replace(':', '') + '00'


def plan_props(p):
    """The VEVENT properties Twofold owns, from a plan payload."""
    start, end = p['start'], p['end']
    end_date = p['date']
    if end <= start:  # crosses midnight
        end_date = (dt.date.fromisoformat(p['date']) + dt.timedelta(days=1)).isoformat()
    lines = [
        'SUMMARY:' + escape(p.get('title', '')),
        'DTSTART;TZID=%s:%s' % (TZNAME, local_dt(p['date'], start)),
        'DTEND;TZID=%s:%s' % (TZNAME, local_dt(end_date, end)),
        'DTSTAMP:' + stamp(),
        'LAST-MODIFIED:' + stamp(),
    ]
    days = p.get('days') or []
    if days:
        rule = 'RRULE:FREQ=WEEKLY;BYDAY=' + ','.join(WD[d] for d in sorted(days))
        if p.get('until'):
            u = dt.datetime.combine(dt.date.fromisoformat(p['until']), dt.time(23, 59, 59)).replace(tzinfo=LOCAL)
            rule += ';UNTIL=' + u.astimezone(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
        lines.append(rule)
        for s in sorted(set(p.get('skip') or [])):
            lines.append('EXDATE;TZID=%s:%s' % (TZNAME, local_dt(s, start)))
    return lines


def new_ics(p, uid):
    body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Twofold//Plan vs Actual//ZH', 'CALSCALE:GREGORIAN']
    body += vtimezone()
    body += ['BEGIN:VEVENT', 'UID:' + uid, 'CREATED:' + stamp()] + plan_props(p)
    if p.get('id'):
        body.append('X-TWOFOLD-ID:' + p['id'])
    if p.get('cat'):
        body.append('X-TWOFOLD-CAT:' + escape(p['cat']))
    body += ['END:VEVENT', 'END:VCALENDAR']
    return '\r\n'.join(fold(l) for l in body) + '\r\n'


OWNED = {'SUMMARY', 'DTSTART', 'DTEND', 'DURATION', 'RRULE', 'EXDATE', 'DTSTAMP', 'LAST-MODIFIED', 'X-TWOFOLD-CAT'}


def patch_ics(ics, p):
    """Rewrite only the fields Twofold edits in the master VEVENT; keep alarms, notes, attendees…"""
    lines = unfold(ics)
    out, depth, in_master, master_done, has_tz, seq_seen = [], [], False, False, False, False
    tz_block = vtimezone()
    for line in lines:
        name, params, value = parse_line(line)
        if name == 'BEGIN':
            depth.append(value.upper())
            if value.upper() == 'VTIMEZONE':
                pass
            if value.upper() == 'VEVENT':
                in_master = True  # decided below once we know if it's an override
                start_idx = len(out)
            out.append(line)
            continue
        if name == 'END':
            comp = depth.pop() if depth else ''
            if comp == 'VEVENT':
                block = out[start_idx:]
                is_override = any(parse_line(l)[0] == 'RECURRENCE-ID' for l in block)
                if not is_override and not master_done:
                    kept = [block[0]]
                    sub = 0
                    for l in block[1:]:
                        n2, _, v2 = parse_line(l)
                        if n2 == 'BEGIN':
                            sub += 1
                        if sub == 0 and n2 in OWNED:
                            continue
                        if sub == 0 and n2 == 'SEQUENCE':
                            try:
                                l = 'SEQUENCE:%d' % (int(v2) + 1)
                            except ValueError:
                                pass
                        if n2 == 'END':
                            sub -= 1
                        kept.append(l)
                    kept[1:1] = plan_props(p)
                    if p.get('cat'):
                        kept.append('X-TWOFOLD-CAT:' + escape(p['cat']))
                    out[start_idx:] = kept
                    master_done = True
            if comp == 'VTIMEZONE':
                tzid = [parse_line(l)[2] for l in out if parse_line(l)[0] == 'TZID']
                if TZNAME in tzid:
                    has_tz = True
            out.append(line)
            continue
        out.append(line)
    if not has_tz:
        # put our VTIMEZONE right after the VCALENDAR header properties
        idx = next((i for i, l in enumerate(out) if l.upper().startswith('BEGIN:V') and not l.upper().startswith('BEGIN:VCALENDAR')), len(out) - 1)
        out[idx:idx] = tz_block
    return '\r\n'.join(fold(l) for l in out) + '\r\n'


# ---------------------------------------------------------------- CalDAV client

def _ssl_ctx():
    try:
        import certifi  # noqa
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        return ssl.create_default_context()


class CalDAV:
    def __init__(self, user, password):
        self.auth = 'Basic ' + base64.b64encode((user + ':' + password).encode()).decode()
        self.ctx = _ssl_ctx()
        self.home = None

    def req(self, method, url, body=None, headers=None, depth=None):
        h = {'Authorization': self.auth, 'User-Agent': 'Twofold/1.0'}
        if body is not None:
            h['Content-Type'] = 'application/xml; charset=utf-8'
        if depth is not None:
            h['Depth'] = str(depth)
        h.update(headers or {})
        data = body.encode('utf-8') if isinstance(body, str) else body
        for _ in range(5):
            r = urllib.request.Request(url, data=data, method=method, headers=h)
            try:
                with urllib.request.urlopen(r, context=self.ctx, timeout=30) as resp:
                    return resp.status, dict(resp.headers), resp.read().decode('utf-8', 'replace')
            except urllib.error.HTTPError as e:
                if e.code in (301, 302, 307, 308) and e.headers.get('Location'):
                    url = urllib.parse.urljoin(url, e.headers['Location'])
                    continue
                return e.code, dict(e.headers), e.read().decode('utf-8', 'replace')
        raise RuntimeError('too many redirects')

    def propfind(self, url, inner, depth=0):
        body = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/" xmlns:a="http://apple.com/ns/ical/"><d:prop>%s</d:prop></d:propfind>' % inner
        st, _, text = self.req('PROPFIND', url, body, depth=depth)
        if st == 401:
            raise PermissionError('iCloud 拒絕登入：請確認 Apple ID 和 App 專用密碼')
        if st >= 400:
            raise RuntimeError('PROPFIND %s → %s' % (url, st))
        return ET.fromstring(text), url

    def discover(self):
        if self.home:
            return self.home
        x, u = self.propfind(ICLOUD, '<d:current-user-principal/>')
        href = x.find('.//d:current-user-principal/d:href', NS).text
        x, u = self.propfind(urllib.parse.urljoin(ICLOUD, href), '<c:calendar-home-set/>')
        self.home = urllib.parse.urljoin(u, x.find('.//c:calendar-home-set/d:href', NS).text.strip())
        return self.home

    def calendars(self):
        home = self.discover()
        x, _ = self.propfind(home, '<d:displayname/><d:resourcetype/><c:supported-calendar-component-set/><a:calendar-color/><d:current-user-privilege-set/>', depth=1)
        out = []
        for r in x.findall('d:response', NS):
            if r.find('.//d:resourcetype/c:calendar', NS) is None:
                continue
            comps = [c.get('name') for c in r.findall('.//c:supported-calendar-component-set/c:comp', NS)]
            if comps and 'VEVENT' not in comps:
                continue
            name = r.findtext('.//d:displayname', default='', namespaces=NS) or '(未命名)'
            color = (r.findtext('.//a:calendar-color', default='', namespaces=NS) or '')[:7]
            readonly = r.find('.//d:current-user-privilege-set', NS) is not None and r.find('.//d:privilege/d:write', NS) is None and r.find('.//d:privilege/d:all', NS) is None and r.find('.//d:privilege/d:write-content', NS) is None
            out.append({'url': urllib.parse.urljoin(home, r.findtext('d:href', namespaces=NS)), 'name': name, 'color': color, 'readonly': readonly})
        return out

    def resources(self, cal_url, win_from, win_to):
        f = win_from.strftime('%Y%m%dT000000Z')
        t = (win_to + dt.timedelta(days=1)).strftime('%Y%m%dT000000Z')
        body = ('<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">'
                '<d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">'
                '<c:time-range start="%s" end="%s"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>') % (f, t)
        st, _, text = self.req('REPORT', cal_url, body, depth=1)
        if st >= 400:
            raise RuntimeError('REPORT %s → %s' % (cal_url, st))
        x = ET.fromstring(text)
        out = []
        for r in x.findall('d:response', NS):
            data = r.findtext('.//c:calendar-data', namespaces=NS)
            if data:
                out.append((urllib.parse.urljoin(cal_url, r.findtext('d:href', namespaces=NS)), r.findtext('.//d:getetag', default='', namespaces=NS), data))
        return out

    def get(self, href):
        st, h, text = self.req('GET', href)
        if st >= 400:
            raise RuntimeError('GET → %s' % st)
        return text, h.get('ETag') or h.get('Etag') or ''

    def etag(self, href):
        x, _ = self.propfind(href, '<d:getetag/>')
        return x.findtext('.//d:getetag', default='', namespaces=NS)

    def put(self, href, ics, etag=None):
        hdr = {'Content-Type': 'text/calendar; charset=utf-8'}
        if etag:
            hdr['If-Match'] = etag
        else:
            hdr['If-None-Match'] = '*'
        st, h, text = self.req('PUT', href, ics.encode('utf-8'), headers=hdr)
        if st == 412:
            raise ConflictError()
        if st >= 400:
            raise RuntimeError('PUT → %s %s' % (st, text[:200]))
        return h.get('ETag') or h.get('Etag') or self.etag(href)

    def delete(self, href, etag=None):
        st, _, _ = self.req('DELETE', href, headers={'If-Match': etag} if etag else {})
        if st == 412:
            raise ConflictError()
        if st >= 400 and st != 404:
            raise RuntimeError('DELETE → %s' % st)

    def mkcalendar(self, name, color='#1F5C45'):
        url = self.discover() + str(uuid.uuid4()).upper() + '/'
        body = ('<?xml version="1.0" encoding="utf-8"?><c:mkcalendar xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/">'
                '<d:set><d:prop><d:displayname>%s</d:displayname><a:calendar-color>%sFF</a:calendar-color>'
                '<c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set></d:prop></d:set></c:mkcalendar>') % (name, color)
        st, _, text = self.req('MKCALENDAR', url, body)
        if st >= 400:
            raise RuntimeError('MKCALENDAR → %s %s' % (st, text[:200]))
        return url


class ConflictError(Exception):
    pass


class MockCalDAV:
    """In-memory stand-in with a couple of sample calendars (python3 serve.py --mock)."""

    def __init__(self):
        self.home = 'https://mock.local/home/'
        self.cals = {self.home + 'school/': {'name': '學校', 'color': '#3F6FD8', 'items': {}},
                     self.home + 'home/': {'name': '家', 'color': '#2E9E5B', 'items': {}}}
        today = dt.date.today()
        mon = today - dt.timedelta(days=today.weekday())
        self._seed(self.home + 'school/', 'ensf608', 'ENSF608 Databases', mon - dt.timedelta(days=21), '14:00', '14:50', [1, 3, 5])
        self._seed(self.home + 'school/', 'ensf611', 'ENSF611 Machine Learning for SE', mon - dt.timedelta(days=20), '12:30', '13:45', [2, 4])
        self._seed(self.home + 'home/', 'dentist', '牙醫', today + dt.timedelta(days=2), '10:00', '11:00', [])
        allday = ('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:due612\r\nSUMMARY:612 project 截止\r\nDTSTART;VALUE=DATE:%s\r\n'
                  'DTEND;VALUE=DATE:%s\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n') % ((today + dt.timedelta(days=5)).strftime('%Y%m%d'), (today + dt.timedelta(days=6)).strftime('%Y%m%d'))
        self.cals[self.home + 'school/']['items'][self.home + 'school/due612.ics'] = ['"1"', allday]
        monthly = ('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:rent\r\nSUMMARY:付房租\r\nDTSTART:%sT090000\r\nDTEND:%sT091500\r\n'
                   'RRULE:FREQ=MONTHLY;BYMONTHDAY=1\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n') % (('%d%02d01' % (today.year, today.month),) * 2)
        self.cals[self.home + 'home/']['items'][self.home + 'home/rent.ics'] = ['"1"', monthly]
        self.n = 1

    def _seed(self, cal, uid, title, date, s, e, days):
        p = {'title': title, 'date': date.isoformat(), 'start': s, 'end': e, 'days': days}
        ics = new_ics(p, uid).replace('X-TWOFOLD', 'X-OTHER')
        self.cals[cal]['items'][cal + uid + '.ics'] = ['"1"', ics]

    def discover(self):
        return self.home

    def calendars(self):
        return [{'url': u, 'name': c['name'], 'color': c['color'], 'readonly': False} for u, c in self.cals.items()]

    def resources(self, cal_url, win_from, win_to):
        return [(h, v[0], v[1]) for h, v in self.cals[cal_url]['items'].items()]

    def _find(self, href):
        for c in self.cals.values():
            if href in c['items']:
                return c
        return None

    def get(self, href):
        c = self._find(href)
        if not c:
            raise RuntimeError('GET → 404')
        return c['items'][href][1], c['items'][href][0]

    def put(self, href, ics, etag=None):
        c = self._find(href) or self.cals[href.rsplit('/', 1)[0] + '/']
        cur = c['items'].get(href)
        if etag and cur and cur[0] != etag:
            raise ConflictError()
        self.n += 1
        c['items'][href] = ['"%d"' % self.n, ics]
        return c['items'][href][0]

    def delete(self, href, etag=None):
        c = self._find(href)
        if c:
            c['items'].pop(href, None)

    def mkcalendar(self, name, color='#1F5C45'):
        url = self.home + 'twofold/'
        self.cals.setdefault(url, {'name': name, 'color': color, 'items': {}})
        return url


# ---------------------------------------------------------------- API

class State:
    client = None
    mock = False


def load_client():
    if State.mock:
        if not State.client:
            State.client = MockCalDAV()
        return State.client
    if State.client:
        return State.client
    try:
        with open(CONF) as f:
            c = json.load(f)
        State.client = CalDAV(c['user'], c['password'])
    except (OSError, ValueError, KeyError):
        State.client = None
    return State.client


def api(method, path, q, body):
    if path == '/api/cal/status':
        c = load_client()
        return {'available': True, 'configured': bool(c), 'mock': State.mock, 'tz': TZNAME,
                'user': None if State.mock or not c else json.load(open(CONF)).get('user')}
    if path == '/api/cal/login' and method == 'POST':
        cl = CalDAV(body['user'].strip(), body['password'].strip().replace(' ', ''))
        cals = cl.calendars()
        os.makedirs(CONF_DIR, exist_ok=True)
        with open(CONF, 'w') as f:
            json.dump({'user': body['user'].strip(), 'password': body['password'].strip().replace(' ', '')}, f)
        os.chmod(CONF, 0o600)
        State.client = cl
        return {'ok': True, 'calendars': cals}
    if path == '/api/cal/logout' and method == 'POST':
        if os.path.exists(CONF):
            os.remove(CONF)
        State.client = None
        return {'ok': True}
    c = load_client()
    if not c:
        raise PermissionError('還沒登入 iCloud')
    if path == '/api/cal/calendars':
        return {'calendars': c.calendars()}
    if path == '/api/cal/ensure' and method == 'POST':
        for cal in c.calendars():
            if cal['name'] == TWOFOLD_CAL_NAME:
                return {'url': cal['url'], 'created': False}
        return {'url': c.mkcalendar(TWOFOLD_CAL_NAME), 'created': True}
    if path == '/api/cal/events':
        f = dt.date.fromisoformat(q['from'][0])
        t = dt.date.fromisoformat(q['to'][0])
        out, errors = [], []
        for url in [u for u in q.get('cals', [''])[0].split('\n') if u]:
            try:
                for href, etag, data in c.resources(url, f, t):
                    try:
                        out += events_from_resource(data, href, etag, url, f, t)
                    except Exception as e:  # one broken event shouldn't stop the rest
                        errors.append('%s: %s' % (href.rsplit('/', 1)[-1], e))
            except Exception as e:
                errors.append('%s: %s' % (url, e))
                out.append({'calError': url})
        return {'events': out, 'errors': errors}
    if path == '/api/cal/save' and method == 'POST':
        p = body['plan']
        if body.get('href'):
            ics, _ = c.get(body['href'])
            etag = c.put(body['href'], patch_ics(ics, p), body.get('etag'))
            return {'href': body['href'], 'etag': etag}
        uid = 'twofold-' + p['id']
        href = body['cal'] + uid + '.ics'
        try:
            etag = c.put(href, new_ics(p, uid))
        except ConflictError:  # already there (e.g. a previous run lost its link): overwrite
            _, cur = c.get(href)
            etag = c.put(href, new_ics(p, uid), cur or None)
        return {'href': href, 'etag': etag, 'uid': uid}
    if path == '/api/cal/delete' and method == 'POST':
        c.delete(body['href'], body.get('etag'))
        return {'ok': True}
    raise FileNotFoundError(path)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, fmt, *args):
        if self.path.startswith('/api/'):
            sys.stderr.write('[api] %s\n' % (fmt % args))

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def _api(self, method):
        host = self.client_address[0]
        if host not in ('127.0.0.1', '::1', '::ffff:127.0.0.1'):
            return self._json(403, {'error': '行事曆同步只能在這台 Mac 上使用'})
        u = urllib.parse.urlparse(self.path)
        body = {}
        if method == 'POST':
            n = int(self.headers.get('Content-Length') or 0)
            body = json.loads(self.rfile.read(n) or b'{}')
        try:
            self._json(200, api(method, u.path, urllib.parse.parse_qs(u.query), body))
        except ConflictError:
            self._json(409, {'error': 'conflict'})
        except PermissionError as e:
            self._json(401, {'error': str(e)})
        except FileNotFoundError:
            self._json(404, {'error': 'not found'})
        except urllib.error.URLError as e:
            msg = str(e.reason)
            if 'CERTIFICATE_VERIFY_FAILED' in msg:
                msg = 'Python 沒有 SSL 憑證：請執行「/Applications/Python 3.x/Install Certificates.command」，或改用 /usr/bin/python3'
            self._json(502, {'error': '連不上 iCloud：' + msg})
        except Exception as e:
            self._json(500, {'error': str(e)})

    def _json(self, code, obj):
        data = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.startswith('/api/'):
            return self._api('GET')
        return super().do_GET()

    def do_POST(self):
        if self.path.startswith('/api/'):
            return self._api('POST')
        self.send_error(405)


def main():
    ap = argparse.ArgumentParser(description='Twofold local server')
    ap.add_argument('--port', type=int, default=8000)
    ap.add_argument('--lan', action='store_true', help='also listen on the local network (for your phone)')
    ap.add_argument('--mock', action='store_true', help='use a fake in-memory calendar')
    a = ap.parse_args()
    State.mock = a.mock
    host = '0.0.0.0' if a.lan else '127.0.0.1'
    srv = http.server.ThreadingHTTPServer((host, a.port), Handler)
    print('Twofold: http://localhost:%d  (time zone %s%s)' % (a.port, TZNAME, ', mock calendar' if a.mock else ''))
    if a.lan:
        print('Phone on the same Wi-Fi: http://<this Mac\'s IP>:%d  (calendar sync runs on the Mac only)' % a.port)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
