import type { Tx } from "./db";

export async function latestRate(tx: Tx, currency: string, onDate: string) {
  const [row] = await tx<
    { usd_per_unit: string; rate_date: string }[]
  >`select usd_per_unit, rate_date from exchange_rates where currency = ${currency} and rate_date <= ${onDate} order by rate_date desc limit 1`;
  return row ?? null;
}
export async function upsertRate(tx: Tx, currency: string, date: string, rate: string, by: string | null) {
  await tx`insert into exchange_rates (currency, rate_date, usd_per_unit, created_by) values (${currency}, ${date}, ${rate}, ${by})
    on conflict (currency, rate_date) do update set usd_per_unit = excluded.usd_per_unit, created_by = excluded.created_by`;
}
export async function actorRow(tx: Tx, userId: string) {
  const [row] = await tx<
    { email: string; full_name: string; active: boolean; roles: string[]; supplier_id: string | null }[]
  >`
    select p.email, p.full_name, p.active, coalesce(array_agg(r.role) filter (where r.role is not null), '{}') as roles, (select supplier_id from supplier_users u where u.user_id = p.user_id) as supplier_id
    from profiles p left join staff_roles r using (user_id) where p.user_id = ${userId} group by p.user_id`;
  return row ?? null;
}
export async function upsertProfile(tx: Tx, userId: string, email: string, name: string) {
  await tx`insert into profiles (user_id, email, full_name) values (${userId}, ${email}, ${name}) on conflict (user_id) do update set full_name = coalesce(nullif(excluded.full_name, ''), profiles.full_name), active = true`;
}
export async function replaceRoles(tx: Tx, userId: string, roles: string[], by: string | null) {
  await tx`delete from staff_roles where user_id = ${userId}`;
  for (const role of roles)
    await tx`insert into staff_roles (user_id, role, granted_by) values (${userId}, ${role}, ${by})`;
}
export async function setProfileActive(tx: Tx, userId: string, active: boolean) {
  await tx`update profiles set active = ${active} where user_id = ${userId}`;
}
export async function otherAdmins(tx: Tx, userId: string) {
  await tx`select pg_advisory_xact_lock(hashtextextended('admins', 0))`;
  const [row] = await tx<
    { n: number }[]
  >`select count(*)::int as n from staff_roles r join profiles p using (user_id) where r.role = 'admin' and p.active and r.user_id <> ${userId}`;
  return row!.n;
}
export async function setBusiness(
  tx: Tx,
  values: {
    name: string;
    legal_name: string;
    email: string;
    phone: string;
    tax_id: string;
    address: object;
    settings: object;
  },
) {
  await tx`update businesses set name = ${values.name}, legal_name = ${values.legal_name}, email = ${values.email}, phone = ${values.phone}, tax_id = ${values.tax_id}, address = ${tx.json(values.address as never)}, settings = ${tx.json(values.settings as never)}, updated_at = now()`;
}
export async function clearDefaultWarehouse(tx: Tx) {
  await tx`update warehouses set is_default = false where is_default`;
}
export async function setCurrency(tx: Tx, code: string, name: string, active: boolean) {
  await tx`insert into currencies (code, name, active) values (${code}, ${name}, ${active}) on conflict (code) do update set name = excluded.name, active = excluded.active`;
}
