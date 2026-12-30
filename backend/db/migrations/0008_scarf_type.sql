-- Wardrobe: a new clothing type, "scarf" (scarves, shawls, pashminas, snoods and wraps),
-- listed right after "accessory". Existing pieces keep their type; only the allowed list grows.
alter table clothing_items drop constraint clothing_items_category_check;
alter table clothing_items add constraint clothing_items_category_check
  check (category in ('top', 'bottom', 'dress', 'outerwear', 'shoes', 'bag', 'accessory', 'scarf'));
