-- WARNING: This schema is for context only and is not meant to be run.
-- Table order and constraints may not be valid for execution.

CREATE TABLE public.materials (
  id bigint NOT NULL,
  name text,
  unit text,
  CONSTRAINT materials_pkey PRIMARY KEY (id)
);
CREATE TABLE public.suppliers (
  id bigint NOT NULL,
  name text,
  CONSTRAINT suppliers_pkey PRIMARY KEY (id)
);
CREATE TABLE public.inventory_in (
  id bigint NOT NULL,
  inventory_date date,
  supplier_id bigint,
  CONSTRAINT inventory_in_pkey PRIMARY KEY (id),
  CONSTRAINT inventory_in_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id)
);
CREATE TABLE public.inventory_in_detail (
  id bigint NOT NULL,
  inventory_in_id bigint,
  material_id bigint,
  quantity bigint,
  unit_cost double precision,
  total_cost double precision,
  CONSTRAINT inventory_in_detail_pkey PRIMARY KEY (id),
  CONSTRAINT inventory_in_detail_inventory_in_id_fkey FOREIGN KEY (inventory_in_id) REFERENCES public.inventory_in(id),
  CONSTRAINT inventory_in_detail_material_id_fkey FOREIGN KEY (material_id) REFERENCES public.materials(id)
);
CREATE TABLE public.inventory_items (
  id bigint NOT NULL,
  name text,
  unit text,
  conversion_factor bigint,
  CONSTRAINT inventory_items_pkey PRIMARY KEY (id)
);
CREATE TABLE public.inventory_snapshot (
  id bigint NOT NULL,
  snapshot_date date,
  CONSTRAINT inventory_snapshot_pkey PRIMARY KEY (id)
);
CREATE TABLE public.inventory_snapshot_detail (
  id bigint NOT NULL,
  snapshot_id bigint,
  inventory_item_id bigint,
  quantity double precision,
  CONSTRAINT inventory_snapshot_detail_pkey PRIMARY KEY (id),
  CONSTRAINT inventory_snapshot_detail_snapshot_id_fkey FOREIGN KEY (snapshot_id) REFERENCES public.inventory_snapshot(id),
  CONSTRAINT inventory_snapshot_detail_inventory_item_id_fkey FOREIGN KEY (inventory_item_id) REFERENCES public.inventory_items(id)
);
CREATE TABLE public.products (
  id bigint NOT NULL,
  name text,
  unit text,
  conversion_to_5l double precision,
  CONSTRAINT products_pkey PRIMARY KEY (id)
);
CREATE TABLE public.finished_goods_snapshot (
  id bigint NOT NULL,
  snapshot_date text,
  unit_cost double precision,
  CONSTRAINT finished_goods_snapshot_pkey PRIMARY KEY (id)
);
CREATE TABLE public.finished_goods_snapshot_detail (
  id bigint NOT NULL,
  snapshot_id bigint,
  product_id bigint,
  quantity bigint,
  CONSTRAINT finished_goods_snapshot_detail_pkey PRIMARY KEY (id),
  CONSTRAINT finished_goods_snapshot_detail_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id),
  CONSTRAINT finished_goods_snapshot_detail_snapshot_id_fkey FOREIGN KEY (snapshot_id) REFERENCES public.finished_goods_snapshot(id)
);