grant usage on schema public to anon, authenticated;

grant select on public.store_products to anon, authenticated;
grant select, insert, update, delete on public.store_customers to authenticated;
grant select, insert, update, delete on public.store_addresses to authenticated;
grant select, insert, update, delete on public.store_wishlist to authenticated;
grant select on public.store_coupons to authenticated;
grant select on public.store_orders to authenticated;
grant select on public.store_order_items to authenticated;

notify pgrst, 'reload schema';
