// MikroTik site config builder (Tools → Network config).
//
// You describe a site (internet line, VLANs, ports, who may talk to whom) and this file
// writes a RouterOS 7 script (.rsc) that sets the whole router up in one go:
//   - one VLAN-aware bridge, a VLAN interface per network, IP + DHCP for each
//   - trunk ports (to switches / access points) and access ports (one VLAN each)
//   - firewall: guests and isolated networks only get internet, only Management can
//     manage the router, everything between VLANs is blocked unless you allow it
//   - safer defaults: unused services off, Winbox/SSH only from the Management network
//
// Everything runs in the browser. Nothing is saved to Supabase.

// ---------- Types ----------

export type WanType = 'dhcp' | 'static' | 'pppoe'
export type PortMode = 'trunk' | 'access' | 'unused'

export interface Vlan {
  key: string // stable id used by the page (not the VLAN number, which you can change)
  id: number // VLAN number, 1–4094
  name: string // e.g. "VoIP"
  subnet: string // network in CIDR form, e.g. "10.10.30.0/24"
  dhcp: boolean // hand out addresses on this network
  internet: boolean // may this network reach the internet
  reach: string[] // keys of other VLANs this one may start connections to
  management?: boolean // the one network that may manage the router and switches
}

export interface Port {
  name: string // e.g. "ether2"
  mode: PortMode
  vlanKey?: string // for access ports: which VLAN
}

export interface Site {
  siteName: string
  identity: string // router name shown in Winbox
  wanPort: string
  wanType: WanType
  wanAddress: string // static: e.g. "196.25.1.10/29"
  wanGateway: string // static: e.g. "196.25.1.9"
  pppoeUser: string
  pppoePassword: string
  dnsServers: string // comma list, e.g. "1.1.1.1,8.8.8.8"
  ports: Port[]
  vlans: Vlan[]
  runAfterReset: boolean // add a short wait at the top, for "Run After Reset"
  disableSipAlg: boolean // SIP ALG breaks most VoIP phones and PABXes
}

// ---------- Defaults ----------

/** A sensible starting plan. Change whatever doesn't fit the site. */
export function defaultVlans(): Vlan[] {
  return [
    { key: 'mgmt', id: 10, name: 'Management', subnet: '10.10.10.0/24', dhcp: true, internet: true, management: true, reach: [] },
    { key: 'staff', id: 20, name: 'Staff', subnet: '10.10.20.0/24', dhcp: true, internet: true, reach: ['servers', 'printers', 'cctv'] },
    { key: 'voip', id: 30, name: 'VoIP', subnet: '10.10.30.0/24', dhcp: true, internet: true, reach: ['servers'] },
    { key: 'servers', id: 40, name: 'Servers', subnet: '10.10.40.0/24', dhcp: false, internet: true, reach: [] },
    { key: 'printers', id: 50, name: 'Printers', subnet: '10.10.50.0/24', dhcp: true, internet: true, reach: ['servers'] },
    { key: 'cctv', id: 60, name: 'CCTV', subnet: '10.10.60.0/24', dhcp: true, internet: true, reach: [] },
    { key: 'iot', id: 70, name: 'IoT', subnet: '10.10.70.0/24', dhcp: true, internet: true, reach: [] },
    { key: 'guest', id: 99, name: 'Guest', subnet: '10.10.99.0/24', dhcp: true, internet: true, reach: [] },
  ]
}

/** Port list for a router with `count` ethernet ports and `sfp` SFP+ ports. */
export function makePorts(count: number, sfp: number, old: Port[] = []): Port[] {
  const names = [
    ...Array.from({ length: count }, (_, i) => `ether${i + 1}`),
    ...Array.from({ length: sfp }, (_, i) => `sfp-sfpplus${i + 1}`),
  ]
  return names.map((name, i) => {
    const kept = old.find((p) => p.name === name)
    if (kept) return kept
    // New ports: ether2 = trunk to the switches, ether3 = a management port for your laptop, rest = Staff.
    if (i === 1) return { name, mode: 'trunk' }
    if (i === 2) return { name, mode: 'access', vlanKey: 'mgmt' }
    return { name, mode: 'access', vlanKey: 'staff' }
  })
}

export function defaultSite(): Site {
  const vlans = defaultVlans()
  return {
    siteName: 'New site',
    identity: 'router-newsite',
    wanPort: 'ether1',
    wanType: 'dhcp',
    wanAddress: '',
    wanGateway: '',
    pppoeUser: '',
    pppoePassword: '',
    dnsServers: '1.1.1.1,8.8.8.8',
    ports: makePorts(5, 0),
    vlans,
    runAfterReset: true,
    disableSipAlg: true,
  }
}

// ---------- IP maths ----------

/** "10.0.0.1" → number, or null when it isn't a valid address. */
export function ipToInt(ip: string): number | null {
  const parts = ip.trim().split('.')
  if (parts.length !== 4) return null
  let n = 0
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255) return null
    n = n * 256 + Number(p)
  }
  return n
}

export function intToIp(n: number): string {
  return [24, 16, 8, 0].map((shift) => Math.floor(n / 2 ** shift) % 256).join('.')
}

export interface Network {
  network: number // first address
  prefix: number // e.g. 24
  size: number // number of addresses
}

/** "10.10.30.0/24" → network details, or null when it isn't a valid network. */
export function parseCidr(cidr: string): Network | null {
  const m = cidr.trim().match(/^([\d.]+)\/(\d{1,2})$/)
  if (!m) return null
  const ip = ipToInt(m[1])
  const prefix = Number(m[2])
  if (ip === null || prefix < 1 || prefix > 32) return null
  const size = 2 ** (32 - prefix)
  return { network: ip - (ip % size), prefix, size }
}

/** Router address (first usable) and DHCP range (from about 10% in, up to the last usable). */
export function plan(net: Network) {
  const gateway = net.network + 1
  const last = net.network + net.size - 2
  const start = net.network + (net.size >= 64 ? 100 % net.size : Math.max(2, Math.floor(net.size / 4)))
  return { gateway: intToIp(gateway), poolStart: intToIp(Math.min(start, last)), poolEnd: intToIp(last), network: intToIp(net.network) }
}

function overlaps(a: Network, b: Network) {
  return a.network < b.network + b.size && b.network < a.network + a.size
}

// ---------- Checking ----------

export interface Check {
  errors: string[] // must be fixed before the script is made
  warnings: string[] // worth knowing, but the script still works
}

export function checkSite(site: Site): Check {
  const errors: string[] = []
  const warnings: string[] = []
  const nets: { name: string; net: Network }[] = []

  if (!site.vlans.length) errors.push('Add at least one VLAN.')
  const ids = new Set<number>()
  for (const v of site.vlans) {
    const label = v.name || `VLAN ${v.id}`
    if (!v.name.trim()) errors.push(`A VLAN has no name (VLAN ${v.id}).`)
    if (!Number.isInteger(v.id) || v.id < 2 || v.id > 4094) errors.push(`${label}: the VLAN number must be between 2 and 4094.`)
    if (ids.has(v.id)) errors.push(`VLAN number ${v.id} is used twice.`)
    ids.add(v.id)
    const net = parseCidr(v.subnet)
    if (!net) errors.push(`${label}: "${v.subnet}" isn't a valid network. Use the form 10.10.30.0/24.`)
    else if (net.prefix < 16 || net.prefix > 29) errors.push(`${label}: use a network between /16 and /29.`)
    else {
      for (const other of nets) if (overlaps(net, other.net)) errors.push(`${label} overlaps with ${other.name}.`)
      nets.push({ name: label, net })
    }
  }

  const mgmt = site.vlans.filter((v) => v.management)
  if (mgmt.length !== 1) errors.push('Mark exactly one VLAN as the Management network.')

  if (!site.ports.some((p) => p.name === site.wanPort)) errors.push('Pick the internet (WAN) port.')
  if (site.wanType === 'static') {
    const net = parseCidr(site.wanAddress)
    if (!net || !site.wanAddress.includes('/')) errors.push('Internet: type the static address with its size, e.g. 196.25.1.10/29.')
    if (ipToInt(site.wanGateway) === null) errors.push('Internet: type the gateway the ISP gave you, e.g. 196.25.1.9.')
  }
  if (site.wanType === 'pppoe' && !site.pppoeUser.trim()) errors.push('Internet: type the PPPoE username.')
  for (const s of site.dnsServers.split(',').map((d) => d.trim()).filter(Boolean)) {
    if (ipToInt(s) === null) errors.push(`DNS: "${s}" isn't an IP address.`)
  }

  const lanPorts = site.ports.filter((p) => p.name !== site.wanPort && p.mode !== 'unused')
  if (!lanPorts.length) errors.push('Use at least one port for the network (a trunk or an access port).')
  for (const p of lanPorts) {
    if (p.mode === 'access' && !site.vlans.some((v) => v.key === p.vlanKey)) errors.push(`${p.name}: pick a VLAN for this access port.`)
  }

  if (mgmt.length === 1 && !lanPorts.some((p) => p.mode === 'access' && p.vlanKey === mgmt[0].key)) {
    warnings.push('No port is set to the Management VLAN. Keep one, so you can plug in a laptop if the switches are down.')
  }
  if (!lanPorts.some((p) => p.mode === 'trunk')) warnings.push('No trunk port. Switches and access points need a trunk to carry all the VLANs.')
  if (site.wanType === 'pppoe') warnings.push('The PPPoE password is written into the script file. Keep the file safe, and delete it once the router is set up.')
  return { errors, warnings }
}

// ---------- Writing the script ----------

/** Safe text for names and comments inside the script. */
function clean(text: string) {
  return text.replace(/[^\w .-]/g, '').trim() || 'site'
}

/** Short, lowercase name for interfaces, e.g. "VoIP Phones" → "voip-phones". */
function slug(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'net'
}

/** Quote a value for RouterOS: \ " $ and ? must be escaped. */
function quote(text: string) {
  return `"${text.replace(/[\\"$?]/g, (c) => '\\' + c)}"`
}

export function vlanInterface(v: Vlan) {
  return `vlan${v.id}-${slug(v.name)}`
}

/** Build the .rsc script. Call checkSite first; this assumes the site has no errors. */
export function buildScript(site: Site, madeOn = new Date()): string {
  const out: string[] = []
  const line = (s = '') => out.push(s)
  const section = (title: string) => { line(); line(`# ---------- ${title} ----------`) }

  const vlans = [...site.vlans].sort((a, b) => a.id - b.id)
  const mgmt = vlans.find((v) => v.management)!
  const mgmtNet = parseCidr(mgmt.subnet)!
  const byKey = new Map(vlans.map((v) => [v.key, v]))
  const lanPorts = site.ports.filter((p) => p.name !== site.wanPort && p.mode !== 'unused')
  const trunks = lanPorts.filter((p) => p.mode === 'trunk').map((p) => p.name)
  const dns = site.dnsServers.split(',').map((d) => d.trim()).filter(Boolean).join(',')

  line(`# Network config for ${clean(site.siteName)}, made with Work Hub on ${madeOn.toISOString().slice(0, 10)}`)
  line('# For MikroTik RouterOS 7. Best loaded on a router reset with "No Default Configuration":')
  line('#   System > Reset Configuration > tick No Default Configuration > Run After Reset: this file')
  line(`# Afterwards, manage the router from the ${clean(mgmt.name)} network (VLAN ${mgmt.id}) only.`)
  if (site.runAfterReset) {
    line()
    line('# Give the ports a moment to appear after a reset.')
    line(':delay 15s')
  }

  section('Router name and clock')
  line(`/system identity set name=${quote(clean(site.identity))}`)
  line('/system clock set time-zone-name=Africa/Johannesburg')
  line('/system ntp client set enabled=yes servers=pool.ntp.org')

  section('Bridge and VLAN interfaces')
  line('# VLAN filtering stays off until the very end, so you are not locked out halfway.')
  line('/interface bridge add name=bridge vlan-filtering=no comment="LAN bridge (carries all VLANs)"')
  for (const v of vlans) line(`/interface vlan add interface=bridge name=${vlanInterface(v)} vlan-id=${v.id} comment=${quote(clean(v.name))}`)

  section('Interface lists (used by the firewall)')
  line('/interface list add name=WAN comment="Internet"')
  line('/interface list add name=LAN comment="All inside networks"')
  line('/interface list add name=MGMT comment="May manage the router"')
  line(`/interface list member add list=WAN interface=${site.wanPort}`)
  for (const v of vlans) line(`/interface list member add list=LAN interface=${vlanInterface(v)}`)
  line(`/interface list member add list=MGMT interface=${vlanInterface(mgmt)}`)

  section('Internet (WAN)')
  if (site.wanType === 'dhcp') {
    line(`/ip dhcp-client add interface=${site.wanPort} add-default-route=yes use-peer-dns=no disabled=no comment="Internet"`)
  } else if (site.wanType === 'static') {
    line(`/ip address add address=${site.wanAddress.trim()} interface=${site.wanPort} comment="Internet"`)
    line(`/ip route add dst-address=0.0.0.0/0 gateway=${site.wanGateway.trim()} comment="Internet"`)
  } else {
    line(`/interface pppoe-client add name=pppoe-out1 interface=${site.wanPort} user=${quote(site.pppoeUser.trim())} password=${quote(site.pppoePassword)} add-default-route=yes use-peer-dns=no disabled=no comment="Internet"`)
    line('/interface list member add list=WAN interface=pppoe-out1')
    line('# Fixes slow or half-loading websites over PPPoE.')
    line('/ip firewall mangle add chain=forward action=change-mss new-mss=clamp-to-pmtu protocol=tcp tcp-flags=syn out-interface=pppoe-out1 passthrough=yes comment="PPPoE MSS fix"')
  }
  line(`/ip dns set allow-remote-requests=yes servers=${dns || '1.1.1.1,8.8.8.8'}`)

  section('Addresses and DHCP for each VLAN')
  for (const v of vlans) {
    const p = plan(parseCidr(v.subnet)!)
    const net = parseCidr(v.subnet)!
    const name = slug(v.name)
    line(`# ${clean(v.name)} (VLAN ${v.id}): router is ${p.gateway}`)
    line(`/ip address add address=${p.gateway}/${net.prefix} interface=${vlanInterface(v)} comment=${quote(clean(v.name))}`)
    if (v.dhcp) {
      line(`/ip pool add name=pool-${name} ranges=${p.poolStart}-${p.poolEnd}`)
      line(`/ip dhcp-server add name=dhcp-${name} interface=${vlanInterface(v)} address-pool=pool-${name} lease-time=1d disabled=no`)
      line(`/ip dhcp-server network add address=${p.network}/${net.prefix} gateway=${p.gateway} dns-server=${p.gateway} comment=${quote(clean(v.name))}`)
    }
  }

  section('Ports')
  for (const port of lanPorts) {
    if (port.mode === 'trunk') {
      line(`/interface bridge port add bridge=bridge interface=${port.name} frame-types=admit-only-vlan-tagged comment="Trunk: switches and access points"`)
    } else {
      const v = byKey.get(port.vlanKey!)!
      line(`/interface bridge port add bridge=bridge interface=${port.name} pvid=${v.id} frame-types=admit-only-untagged-and-priority-tagged comment=${quote(`Access: ${clean(v.name)}`)}`)
    }
  }
  const unused = site.ports.filter((p) => p.name !== site.wanPort && p.mode === 'unused')
  for (const port of unused) line(`/interface ethernet set [find default-name=${port.name}] disabled=yes comment="Not used"`)

  section('Which VLANs each port carries')
  for (const v of vlans) {
    const untagged = lanPorts.filter((p) => p.mode === 'access' && p.vlanKey === v.key).map((p) => p.name)
    const parts = [`/interface bridge vlan add bridge=bridge vlan-ids=${v.id} tagged=${['bridge', ...trunks].join(',')}`]
    if (untagged.length) parts.push(`untagged=${untagged.join(',')}`)
    parts.push(`comment=${quote(clean(v.name))}`)
    line(parts.join(' '))
  }

  section('Firewall: traffic to the router itself')
  line('/ip firewall filter')
  line('add chain=input action=accept connection-state=established,related,untracked comment="Replies to the router"')
  line('add chain=input action=drop connection-state=invalid comment="Broken packets"')
  line('add chain=input action=accept protocol=icmp comment="Ping"')
  line('add chain=input action=accept in-interface-list=MGMT comment="Management network can manage the router"')
  line('add chain=input action=accept in-interface-list=LAN protocol=udp dst-port=53,67 comment="DNS and DHCP for everyone inside"')
  line('add chain=input action=accept in-interface-list=LAN protocol=tcp dst-port=53 comment="DNS for everyone inside"')
  line('add chain=input action=drop comment="Everything else (including the internet) may not touch the router"')

  section('Firewall: traffic passing through')
  line('/ip firewall filter')
  line('add chain=forward action=fasttrack-connection connection-state=established,related hw-offload=yes comment="Speed up known connections"')
  line('add chain=forward action=accept connection-state=established,related,untracked comment="Replies"')
  line('add chain=forward action=drop connection-state=invalid comment="Broken packets"')
  line('add chain=forward action=drop connection-state=new connection-nat-state=!dstnat in-interface-list=WAN comment="Nothing from the internet comes in unless port-forwarded"')
  for (const v of vlans) {
    if (v.internet) line(`add chain=forward action=accept in-interface=${vlanInterface(v)} out-interface-list=WAN comment=${quote(`${clean(v.name)} to internet`)}`)
  }
  for (const v of vlans) {
    if (v.management) {
      line(`add chain=forward action=accept in-interface=${vlanInterface(v)} out-interface-list=LAN comment=${quote(`${clean(v.name)} may reach every network`)}`)
      continue
    }
    for (const key of v.reach) {
      const to = byKey.get(key)
      if (to && to.key !== v.key) line(`add chain=forward action=accept in-interface=${vlanInterface(v)} out-interface=${vlanInterface(to)} comment=${quote(`${clean(v.name)} to ${clean(to.name)}`)}`)
    }
  }
  line('add chain=forward action=drop comment="Block everything else between networks"')

  section('Firewall: share the internet connection')
  line(`/ip firewall nat add chain=srcnat action=masquerade out-interface-list=WAN comment="Internet sharing"`)
  if (site.disableSipAlg) line('/ip firewall service-port set sip disabled=yes')

  section('Lock down router access')
  line('/ip service set telnet,ftp,www,api,api-ssl disabled=yes')
  line(`/ip service set winbox address=${intToIp(mgmtNet.network)}/${mgmtNet.prefix}`)
  line(`/ip service set ssh address=${intToIp(mgmtNet.network)}/${mgmtNet.prefix}`)
  line('/tool mac-server set allowed-interface-list=MGMT')
  line('/tool mac-server mac-winbox set allowed-interface-list=MGMT')
  line('/ip neighbor discovery-settings set discover-interface-list=MGMT')
  line('/tool bandwidth-server set enabled=no')

  section('Switch on VLAN filtering (last step)')
  line('/interface bridge set bridge vlan-filtering=yes')
  line()
  line(`# Done. Set a strong admin password now: /user set admin password=...`)
  if (trunks.length) line(`# Switches and access points on ${trunks.join(', ')}: put their own management on VLAN ${mgmt.id}.`)
  return out.join('\n') + '\n'
}

/** File name for the download, e.g. "acme-head-office.rsc". */
export function scriptFileName(site: Site) {
  return `${slug(site.siteName) || 'site'}.rsc`
}
