-- Wardrobe: three new clothing types, "trench_coat", "blazer" and "jacket", listed right after
-- "outerwear" (one migration replacing the two separate 0009s of PRs #65 and #66).
-- Every earlier type stays allowed, scarf included. Existing pieces keep their type (a trench
-- coat saved as outerwear stays outerwear): no row is rewritten, only the allowed list grows.
alter table clothing_items drop constraint clothing_items_category_check;
alter table clothing_items add constraint clothing_items_category_check
  check (category in ('top', 'bottom', 'dress', 'outerwear', 'trench_coat', 'blazer', 'jacket', 'shoes', 'bag', 'accessory', 'scarf'));
