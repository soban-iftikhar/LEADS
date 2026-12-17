-- DR-57: give listings saved before the form asked for a property type one, read from their own
-- title and description, so the buyer site's type counts add up to each group's total.
-- Only rows without a type (or with an old value) change; types people chose are kept.

-- the old check only knew the first list; the new one goes back on after the updates
ALTER TABLE app.listings DROP CONSTRAINT IF EXISTS listings_sub_type_check;

-- old values from before the list
UPDATE app.listings SET sub_type = 'flat'  WHERE category = 'FLAT'  AND sub_type = 'apartment';
UPDATE app.listings SET sub_type = 'house' WHERE category = 'HOUSE' AND sub_type = 'villa';

-- commercial: the title names the kind ("1,400 sq ft office"); the description is the fallback
UPDATE app.listings SET sub_type = CASE
    WHEN title ILIKE '%warehouse%' THEN 'warehouse'
    WHEN title ILIKE '%factory%' THEN 'factory'
    WHEN title ILIKE '%showroom%' THEN 'showroom'
    WHEN title ILIKE '%office%' THEN 'office'
    WHEN title ILIKE '%shop%' THEN 'shop'
    WHEN title ILIKE '%plaza%' THEN 'plaza'
    WHEN title ILIKE '%building%' THEN 'building'
    WHEN title ILIKE '%hall%' THEN 'hall'
    WHEN title ILIKE '%hotel%' THEN 'hotel'
    WHEN title ILIKE '%restaurant%' THEN 'restaurant'
    WHEN title ILIKE '%school%' THEN 'school'
    WHEN title ILIKE '%hospital%' THEN 'hospital'
    WHEN title ILIKE '%gym%' THEN 'gym'
    WHEN description ILIKE '%office%' THEN 'office'
    WHEN description ILIKE '%shop%' THEN 'shop'
    WHEN description ILIKE '%plaza%' THEN 'plaza'
    ELSE 'other-commercial'
  END
WHERE category = 'COMMERCIAL'
  AND (sub_type IS NULL OR sub_type NOT IN ('shop','office','plaza','building','showroom','warehouse','factory','hall','hotel','restaurant','school','hospital','gym','other-commercial'));

-- plots: the same, residential when nothing says otherwise
UPDATE app.listings SET sub_type = CASE
    WHEN title ILIKE '%commercial%' THEN 'commercial-plot'
    WHEN title ILIKE '%agricultur%' THEN 'agricultural-land'
    WHEN title ILIKE '%industrial%' THEN 'industrial-land'
    WHEN title ILIKE '%file%' THEN 'plot-file'
    WHEN title ILIKE '%plot form%' THEN 'plot-form'
    WHEN description ILIKE '%commercial plot%' THEN 'commercial-plot'
    WHEN description ILIKE '%agricultur%' THEN 'agricultural-land'
    WHEN description ILIKE '%industrial%' THEN 'industrial-land'
    WHEN description ILIKE '%plot file%' THEN 'plot-file'
    ELSE 'residential-plot'
  END
WHERE category = 'PLOT'
  AND (sub_type IS NULL OR sub_type NOT IN ('residential-plot','commercial-plot','agricultural-land','industrial-land','plot-file','plot-form'));

-- homes without a type are houses and flats
UPDATE app.listings SET sub_type = 'house' WHERE category = 'HOUSE' AND (sub_type IS NULL OR sub_type NOT IN ('house','upper-portion','lower-portion','farm-house','room'));
UPDATE app.listings SET sub_type = 'flat'  WHERE category = 'FLAT'  AND (sub_type IS NULL OR sub_type NOT IN ('flat','penthouse'));

ALTER TABLE app.listings
  ADD CONSTRAINT listings_sub_type_check CHECK (sub_type IS NULL OR sub_type IN (
    'house','flat','upper-portion','lower-portion','farm-house','penthouse','room',
    'residential-plot','commercial-plot','agricultural-land','industrial-land','plot-file','plot-form',
    'shop','office','plaza','building','showroom','warehouse','factory','hall','hotel','restaurant',
    'school','hospital','gym','other-commercial'));
