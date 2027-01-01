import { base, json, str, type Ctx, type IntegrationDef } from './types.ts';

const ACTIONS = new Set(['start', 'shutdown', 'stop', 'reboot']);

function api(ctx: Ctx, path: string, method = 'GET', body?: unknown) {
  const s = ctx.settings;
  return json<{ data: any }>(`${base(s.url)}/api2/json${path}`, {
    method, body,
    insecure: !s.verifyTls,
    headers: { authorization: `PVEAPIToken=${str(s.tokenId)}=${str(s.tokenSecret)}` },
  });
}

// Een back-uptaak nu draaien, zoals "Nu uitvoeren" in Proxmox: de taakinstellingen naar vzdump op elke node.
// Niet als de doelopslag weg is: een vzdump naar een onbereikbare NFS-share blijft hangen en neemt de VM's mee.
const NOT_VZDUMP = new Set(['id', 'type', 'schedule', 'enabled', 'comment', 'next-run', 'repeat-missed', 'starttime', 'dow', 'node', 'prune-backups']);
// Proxmox geeft samengestelde instellingen als object terug ({enabled: 0}), maar wil ze als tekst ontvangen (enabled=0).
// Opruimen (prune-backups) gaat niet mee: dat vraagt het recht om back-ups te wissen. De geplande taak ruimt de extra back-up op.
export const vzdumpParams = (job: Record<string, unknown>) => Object.fromEntries(Object.entries(job).filter(([k]) => !NOT_VZDUMP.has(k))
  .map(([k, v]) => [k, v && typeof v === 'object' ? Object.entries(v).map(([a, b]) => `${a}=${b}`).join(',') : v]));
async function runJob(ctx: Ctx, id: string) {
  if (!/^[\w-]{1,80}$/.test(id)) throw new Error('Ongeldige taak');
  const { data: job } = await api(ctx, `/cluster/backup/${encodeURIComponent(id)}`);
  const { data: res } = await api(ctx, '/cluster/resources');
  const nodes = (res as any[]).filter((r) => r.type === 'node' && r.status === 'online' && (!job.node || r.node === job.node)).map((r) => r.node as string);
  if (!nodes.length) throw new Error('Geen node online voor deze taak');
  for (const n of nodes) {
    if (job.storage && !(res as any[]).some((r) => r.type === 'storage' && r.node === n && r.storage === job.storage && r.status === 'available'))
      throw new Error(`Opslag ${job.storage} is nu niet bereikbaar; back-up niet gestart`);
  }
  const params = vzdumpParams(job);
  for (const n of nodes) await api(ctx, `/nodes/${encodeURIComponent(n)}/vzdump`, 'POST', params);
  return { ok: true };
}

export const proxmox: IntegrationDef = {
  type: 'proxmox',
  label: 'Proxmox',
  description: 'Status van je node, opslag, VM’s en LXC’s.',
  fields: [
    { key: 'url', label: 'Adres', type: 'url', placeholder: 'bijv. https://192.168.1.140:8006' },
    { key: 'tokenId', label: 'API-token ID', type: 'text', placeholder: 'bijv. gebruiker@pam!dashboard' },
    { key: 'tokenSecret', label: 'API-token geheim', type: 'password', secret: true },
    { key: 'verifyTls', label: 'Certificaat controleren', type: 'checkbox', help: 'Uit laten bij het standaard certificaat van Proxmox.' },
  ],
  async test(ctx) {
    const { data } = await api(ctx, '/version');
    return `Verbonden met Proxmox ${data.version}`;
  },
  ops: {
    async overview(ctx) {
      const { data } = await api(ctx, '/cluster/resources');
      const items = data as any[];
      return {
        nodes: items
          .filter((r) => r.type === 'node')
          .map((r) => ({ node: r.node, status: r.status, cpu: r.cpu, mem: r.mem, maxmem: r.maxmem, uptime: r.uptime })),
        guests: items
          .filter((r) => r.type === 'qemu' || r.type === 'lxc')
          .map((r) => ({
            vmid: r.vmid, name: r.name, type: r.type, node: r.node, status: r.status,
            cpu: r.cpu, mem: r.mem, maxmem: r.maxmem, uptime: r.uptime, disk: r.disk, maxdisk: r.maxdisk,
          }))
          .sort((a, b) => a.vmid - b.vmid),
        storage: items
          .filter((r) => r.type === 'storage' && r.status === 'available')
          .map((r) => ({ name: r.storage, node: r.node, disk: r.disk, maxdisk: r.maxdisk }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      };
    },
    // Laatste back-up per gast. Eerst uit de opslag; mag het token die niet zien,
    // dan uit de logs van de laatste back-uptaken (daar staat ook wat mislukte).
    async backups(ctx) {
      const { data } = await api(ctx, '/cluster/resources');
      const items = data as any[];
      const guests = items.filter((r) => r.type === 'qemu' || r.type === 'lxc');
      const stores = items.filter((r) => r.type === 'storage' && r.status === 'available');
      const last = new Map<number, number>();
      const failed = new Map<number, number>();
      await Promise.all(stores.map(async (st) => {
        const res = await api(ctx, `/nodes/${encodeURIComponent(st.node)}/storage/${encodeURIComponent(st.storage)}/content?content=backup`).catch(() => null);
        for (const b of (res?.data ?? []) as any[]) if (b.ctime > (last.get(b.vmid) ?? 0)) last.set(b.vmid, b.ctime);
      }));
      const nodes = [...new Set(guests.map((g) => g.node))];
      const raw = (await Promise.all(nodes.map((n) => api(ctx, `/nodes/${encodeURIComponent(n)}/tasks?typefilter=vzdump&limit=6`)
        .then((r) => (r.data as any[]).map((x) => ({ ...x, node: n }))).catch(() => []))))
        .flat().sort((a, b) => b.starttime - a.starttime);
      // Oudste eerst, zodat een nieuwere taak een oudere uitkomst overschrijft.
      for (const x of [...raw].reverse()) {
        const log = await api(ctx, `/nodes/${encodeURIComponent(x.node)}/tasks/${encodeURIComponent(x.upid)}/log?limit=10000`).then((r) => r.data as any[]).catch(() => []);
        for (const { t } of log) {
          const m = /(Finished|ERROR:) Backup of VM (\d+)/.exec(t);
          if (!m) continue;
          const id = Number(m[2]);
          if (m[1] === 'Finished') { if (x.starttime > (last.get(id) ?? 0)) last.set(id, x.starttime); failed.delete(id); }
          else failed.set(id, x.starttime);
        }
      }
      return {
        guests: guests.map((g) => ({ vmid: g.vmid, name: g.name, type: g.type, last: last.get(g.vmid) ?? null, failed: failed.has(g.vmid) })).sort((a, b) => a.vmid - b.vmid),
        tasks: raw.slice(0, 5).map((x) => ({ at: x.starttime, end: x.endtime, ok: x.status === 'OK', running: !x.endtime, status: x.status ?? 'bezig' })),
      };
    },
    // CPU, geheugen en netwerk van de node over 24 uur (of een week).
    async rrd(ctx, args) {
      const frame = args.frame === 'week' ? 'week' : 'day';
      const { data: nodes } = await api(ctx, '/nodes');
      const node = encodeURIComponent(str(args.node) || (nodes as any[])[0]?.node);
      const { data } = await api(ctx, `/nodes/${node}/rrddata?timeframe=${frame}&cf=AVERAGE`);
      const pts = (data as any[]).filter((p) => p.cpu != null);
      const step = Math.max(1, Math.ceil(pts.length / 240));
      return pts.filter((_, i) => i % step === 0).map((p) => ({ t: p.time, cpu: p.cpu, mem: p.memtotal ? p.memused / p.memtotal : null, netin: p.netin, netout: p.netout }));
    },
    // Laatste taken van het cluster (zoals het Taken-paneel onderin Proxmox), met de naam van de gast erbij.
    async tasks(ctx, args) {
      const [{ data: tasks }, { data: res }] = await Promise.all([api(ctx, '/cluster/tasks'), api(ctx, '/cluster/resources?type=vm')]);
      const names = new Map((res as any[]).map((r) => [String(r.vmid), r.name as string]));
      const hide = args.consoles !== true ? /^(vncproxy|vncshell|termproxy|spiceproxy)$/ : /^$/;
      return (tasks as any[]).filter((t) => !hide.test(t.type)).sort((a, b) => b.starttime - a.starttime).slice(0, 50).map((t) => ({
        upid: t.upid, type: t.type, id: str(t.id), name: names.get(str(t.id)) ?? '', node: t.node, user: str(t.user),
        start: t.starttime, end: t.endtime ?? null, running: !t.endtime, ok: t.status === 'OK', warn: /^WARNINGS/.test(str(t.status)), status: str(t.status),
      }));
    },
    // Alle opslag, ook wat nu weg is (zoals een NAS-share die niet bereikbaar is).
    async storage(ctx) {
      const { data } = await api(ctx, '/cluster/resources?type=storage');
      return (data as any[]).map((r) => ({
        name: r.storage, node: r.node, type: r.plugintype ?? '', content: str(r.content).split(',').filter(Boolean), shared: !!r.shared,
        ok: r.status === 'available', disk: r.disk ?? 0, maxdisk: r.maxdisk ?? 0,
      })).sort((a, b) => a.name.localeCompare(b.name));
    },
    // Geplande back-uptaken (Datacenter → Back-up).
    async jobs(ctx) {
      const { data } = await api(ctx, '/cluster/backup');
      return (data as any[]).map((j) => ({ id: j.id, schedule: j.schedule ?? '', storage: j.storage ?? '', all: !!j.all, vmid: j.vmid ?? '', comment: j.comment ?? '', enabled: j.enabled !== 0 }));
    },
    async action(ctx, args) {
      const action = str(args.action);
      if (action === 'backup') return runJob(ctx, str(args.job));
      const type = str(args.type);
      const vmid = Number(args.vmid);
      if (!ACTIONS.has(action) || !['qemu', 'lxc'].includes(type) || !Number.isInteger(vmid)) throw new Error('Ongeldige actie');
      const node = encodeURIComponent(str(args.node));
      await api(ctx, `/nodes/${node}/${type}/${vmid}/status/${action}`, 'POST');
      return { ok: true };
    },
  },
};
