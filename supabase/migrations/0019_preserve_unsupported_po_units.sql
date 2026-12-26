-- Keep source-reported PO quantities visible when their unit is not supported for calculations.
alter table materials alter column base_unit drop not null;
alter table purchase_order_lines alter column unit drop not null;
alter table purchase_order_lines drop constraint if exists purchase_order_lines_unit_check;
alter table purchase_order_lines add column reported_unit text;
alter table purchase_order_lines add constraint purchase_order_lines_unit_check
  check (unit is null or unit in ('m', 'yd', 'kg', 'pcs'));
