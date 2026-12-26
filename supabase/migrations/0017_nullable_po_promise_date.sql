-- A valid purchase-order line remains useful evidence when its supplier promise date is not recorded.
alter table purchase_order_lines alter column promised_date drop not null;
