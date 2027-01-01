// De auto mag via het dashboard nooit open: niet van het slot, geen klep en geen raam.
// Geldt voor elke tegel; herkend aan de autonaam of aan de namen van Tesla Custom Integration en Teslemetry.
const VAN_AUTO = /^(lock|cover)\.(.*(tesla|model_y).*|.+_(doors|charge_port_latch|charge_cable_lock|frunk|trunk|charger_door|charge_port_door|windows))$/i;
export function autoDicht(entity: string, service: string): boolean {
  if (!VAN_AUTO.test(entity)) return true;
  if (/^lock\./i.test(entity)) return service === 'lock';
  return /_windows$/i.test(entity) && service === 'close_cover';
}
