-- Wardrobe: two new clothing types, "blazer" and "jacket", listed right after "outerwear".
-- Existing pieces keep their type (a blazer saved as outerwear stays outerwear); only the allowed list grows.
alter table clothing_items drop constraint clothing_items_category_check;
alter table clothing_items add constraint clothing_items_category_check
  check (category in ('top', 'bottom', 'dress', 'outerwear', 'blazer', 'jacket', 'shoes', 'bag', 'accessory', 'scarf'));
