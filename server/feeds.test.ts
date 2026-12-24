import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, parseIcs } from './integrations/feeds.ts';

process.env.TZ = 'Europe/Amsterdam';
const hm = (t: number) => new Date(t).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

const ICS = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:a
SUMMARY:Sporten\\, avond
DTSTART;TZID=Europe/Amsterdam:20261019T190000
DTEND;TZID=Europe/Amsterdam:20261019T200000
RRULE:FREQ=WEEKLY;BYDAY=MO,WE
EXDATE;TZID=Europe/Amsterdam:20261028T190000
END:VEVENT
BEGIN:VEVENT
UID:a
RECURRENCE-ID;TZID=Europe/Amsterdam:20261026T190000
SUMMARY:Sporten (later)
DTSTART;TZID=Europe/Amsterdam:20261026T210000
DTEND;TZID=Europe/Amsterdam:20261026T220000
END:VEVENT
BEGIN:VEVENT
UID:b
SUMMARY:GFT
DTSTART;VALUE=DATE:20261030
RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3
END:VEVENT
BEGIN:VEVENT
UID:c
SUMMARY:Vergadering
DTSTART:20261102T080000Z
DURATION:PT1H30M
RRULE:FREQ=MONTHLY;BYDAY=1MO
END:VEVENT
BEGIN:VEVENT
UID:d
SUMMARY:Afgelast
STATUS:CANCELLED
DTSTART:20261027T080000Z
END:VEVENT
END:VCALENDAR`;

test('iCal: herhalingen, zomertijd, uitzonderingen en hele dagen', () => {
  const ev = parseIcs(ICS.replace(/\n/g, '\r\n'), Date.parse('2026-10-20T00:00:00+02:00'), Date.parse('2026-12-08T00:00:00+01:00'));
  const got = ev.map((e) => `${e.title} ${hm(e.start)}${e.allDay ? ' heel' : ''}`);
  assert.deepEqual(got.filter((x) => x.startsWith('Sporten')).slice(0, 4), [
    'Sporten, avond wo 21-10, 19:00', // zomertijd
    'Sporten (later) ma 26-10, 21:00', // losse wijziging vervangt 19:00
    'Sporten, avond ma 2-11, 19:00', // 28-10 overgeslagen (EXDATE); wintertijd blijft 19:00
    'Sporten, avond wo 4-11, 19:00',
  ]);
  assert.ok(!got.some((x) => x.includes('ma 26-10, 19:00')));
  assert.deepEqual(got.filter((x) => x.startsWith('GFT')), ['GFT vr 30-10, 00:00 heel', 'GFT vr 13-11, 00:00 heel', 'GFT vr 27-11, 00:00 heel']);
  assert.deepEqual(got.filter((x) => x.startsWith('Verg')), ['Vergadering ma 2-11, 09:00', 'Vergadering ma 7-12, 09:00']);
  assert.equal(ev.find((e) => e.title === 'Vergadering')!.end - ev.find((e) => e.title === 'Vergadering')!.start, 90 * 60_000);
  assert.ok(!got.some((x) => x.startsWith('Afgelast')));
});

test('RSS en Atom', () => {
  const rss = `<?xml version="1.0"?><rss><channel><title>NOS Nieuws</title>
    <item><title><![CDATA[Kabinet & Kamer]]></title><link>https://nos.nl/l/1</link><pubDate>Tue, 27 Oct 2026 10:00:00 +0100</pubDate>
    <enclosure url="https://cdn.nos.nl/a.jpg" type="image/jpeg"/></item>
    <item><title>Twee</title><link>javascript:alert(1)</link></item></channel></rss>`;
  const a = parseFeed(rss);
  assert.equal(a.length, 2);
  assert.deepEqual(a[0], { title: 'Kabinet & Kamer', link: 'https://nos.nl/l/1', date: Date.parse('2026-10-27T09:00:00Z'), image: 'https://cdn.nos.nl/a.jpg', source: 'NOS Nieuws' });
  assert.equal(a[1].link, '', 'alleen http(s)-links');
  const atom = `<feed><title>Blog</title><entry><title>Hoi &amp; doei</title><link href="https://x.nl/p"/><updated>2026-10-26T12:00:00Z</updated></entry></feed>`;
  assert.deepEqual(parseFeed(atom)[0], { title: 'Hoi & doei', link: 'https://x.nl/p', date: Date.parse('2026-10-26T12:00:00Z'), image: '', source: 'Blog' });
});
