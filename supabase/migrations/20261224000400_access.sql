-- Access rules. Browsers get no write access at all: every change goes through the API's services.
-- Reads made by the API run as the signed-in user, so these policies apply to them too.
create function app.has_role(variadic roles text[]) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff_roles r join public.profiles p using (user_id) where r.user_id = (select auth.uid()) and p.active and (r.role = any (roles) or r.role in ('admin','auditor')));
$$;
create function app.is_staff() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff_roles r join public.profiles p using (user_id) where r.user_id = (select auth.uid()) and p.active);
$$;
create function app.my_supplier() returns uuid language sql stable security definer set search_path = '' as $$
  select u.supplier_id from public.supplier_users u join public.profiles p using (user_id) where u.user_id = (select auth.uid()) and p.active;
$$;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop execute format('alter table public.%I enable row level security', t); end loop;
end $$;
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;
grant execute on function app.has_role(text[]), app.is_staff(), app.my_supplier() to authenticated;
grant select on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
-- Invitation tokens are never readable, not even as a hash.
revoke select on public.supplier_invitations from authenticated;
grant select (id, supplier_id, email, expires_at, accepted_at, revoked_at, created_at) on public.supplier_invitations to authenticated;

do $$ declare r record; begin
  for r in select * from (values
    -- every staff role
    ('{businesses,currencies,exchange_rates,warehouses,bins,products,variants,suppliers,supplier_products,documents,status_history,purchase_orders,po_lines,po_milestones,shipments,shipment_lines,shipment_compliance,receipts,receipt_lines,lot_stock,variant_stock,profiles,requisitions}'::text[], null::text[]),
    ('{proposals,proposal_messages,sourcing_requests,sourcing_request_suppliers,quotations,supplier_notes,supplier_invitations}', '{procurement}'),
    ('{supplier_bills,supplier_bill_lines,match_exceptions,supplier_credits,supplier_payments,payment_allocations}', '{procurement,finance}'),
    ('{supplier_returns,supplier_return_lines}', '{procurement,finance,warehouse}'),
    ('{shipment_costs,landed_cost_runs,landed_cost_lines}', '{procurement,finance,sales}'),
    ('{price_history}', '{sales,finance}'),
    ('{lots,inventory_movements}', '{warehouse,procurement,finance,sales,fulfillment}'),
    ('{customers,orders,order_lines,reservations,fulfillments,fulfillment_lines,customer_returns,customer_return_lines,refunds}', '{sales,fulfillment,finance}'),
    ('{fulfillment_lots,payouts}', '{sales,finance}'),
    ('{financial_events}', '{finance}'),
    ('{outbox,webhook_inbox,integration_mappings,sync_runs}', '{sales,finance}'),
    ('{audit_events,staff_roles}', '{}')
  ) v(tables, roles) loop
    for i in 1..array_length(r.tables, 1) loop
      execute format('create policy staff_read on public.%I for select to authenticated using (%s)', r.tables[i],
        case when r.roles is null then '(select app.is_staff())' else format('(select app.has_role(variadic %L::text[]))', r.roles) end);
    end loop;
  end loop;
end $$;

create policy own_profile on public.profiles for select to authenticated using (user_id = (select auth.uid()));
create policy own_roles on public.staff_roles for select to authenticated using (user_id = (select auth.uid()));
-- Suppliers: only their own rows, and only the tables they need. Prices, margins, customers, landed costs and internal notes have no supplier policy.
create policy currencies_supplier on public.currencies for select to authenticated using ((select app.my_supplier()) is not null);
create policy own_supplier on public.suppliers for select to authenticated using (id = (select app.my_supplier()));
create policy own_proposals on public.proposals for select to authenticated using (supplier_id = (select app.my_supplier()));
create policy own_messages on public.proposal_messages for select to authenticated using (exists (select 1 from public.proposals p where p.id = proposal_id and p.supplier_id = (select app.my_supplier())));
create policy invited_requests on public.sourcing_requests for select to authenticated using (exists (select 1 from public.sourcing_request_suppliers s where s.request_id = id and s.supplier_id = (select app.my_supplier())));
create policy own_request_link on public.sourcing_request_suppliers for select to authenticated using (supplier_id = (select app.my_supplier()));
create policy own_quotations on public.quotations for select to authenticated using (supplier_id = (select app.my_supplier()));
create policy own_pos on public.purchase_orders for select to authenticated using (supplier_id = (select app.my_supplier()) and status not in ('draft','approved'));
create policy own_po_lines on public.po_lines for select to authenticated using (exists (select 1 from public.purchase_orders p where p.id = purchase_order_id and p.supplier_id = (select app.my_supplier()) and p.status not in ('draft','approved')));
create policy own_milestones on public.po_milestones for select to authenticated using (exists (select 1 from public.purchase_orders p where p.id = purchase_order_id and p.supplier_id = (select app.my_supplier())));
create policy own_shipments on public.shipments for select to authenticated using (supplier_id = (select app.my_supplier()));
create policy own_shipment_lines on public.shipment_lines for select to authenticated using (exists (select 1 from public.shipments s where s.id = shipment_id and s.supplier_id = (select app.my_supplier())));
create policy own_shipment_costs on public.shipment_costs for select to authenticated using (from_supplier and exists (select 1 from public.shipments s where s.id = shipment_id and s.supplier_id = (select app.my_supplier())));
create policy own_bills on public.supplier_bills for select to authenticated using (supplier_id = (select app.my_supplier()));
create policy own_bill_lines on public.supplier_bill_lines for select to authenticated using (exists (select 1 from public.supplier_bills b where b.id = bill_id and b.supplier_id = (select app.my_supplier())));
create policy own_exceptions on public.match_exceptions for select to authenticated using (exists (select 1 from public.supplier_bills b where b.id = bill_id and b.supplier_id = (select app.my_supplier())));
create policy own_credits on public.supplier_credits for select to authenticated using (supplier_id = (select app.my_supplier()));
create policy own_payments on public.supplier_payments for select to authenticated using (supplier_id = (select app.my_supplier()));
create policy own_allocations on public.payment_allocations for select to authenticated using (exists (select 1 from public.supplier_bills b where b.id = bill_id and b.supplier_id = (select app.my_supplier())));
create policy own_returns on public.supplier_returns for select to authenticated using (supplier_id = (select app.my_supplier()));
create policy own_return_lines on public.supplier_return_lines for select to authenticated using (exists (select 1 from public.supplier_returns r where r.id = return_id and r.supplier_id = (select app.my_supplier())));
create policy own_documents on public.documents for select to authenticated using (supplier_visible and supplier_id = (select app.my_supplier()));

-- Private file storage. The API hands out short-lived signed links; these rules are the second lock.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 26214400, '{image/jpeg,image/png,image/webp,application/pdf,video/mp4,video/quicktime,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document}')
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy "documents follow their database row" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and exists (select 1 from public.documents d where d.path = name));

insert into public.currencies (code, name) values ('USD', 'US dollar'), ('INR', 'Indian rupee') on conflict do nothing;
insert into public.businesses (name) values ('Angadi Commerce') on conflict do nothing;
create policy staff_read on public.supplier_users for select to authenticated using ((select app.has_role('procurement')) or user_id = (select auth.uid()));
