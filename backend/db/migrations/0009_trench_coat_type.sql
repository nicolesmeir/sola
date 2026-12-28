-- Wardrobe: a new clothing type, "trench_coat", listed right after "outerwear".
-- Existing pieces keep their type (a trench saved as outerwear stays outerwear); only the allowed list grows.
alter table clothing_items drop constraint clothing_items_category_check;
alter table clothing_items add constraint clothing_items_category_check
  check (category in ('top', 'bottom', 'dress', 'outerwear', 'trench_coat', 'shoes', 'bag', 'accessory', 'scarf'));
