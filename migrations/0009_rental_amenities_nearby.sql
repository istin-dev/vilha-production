-- Extra property details. Every column is optional; existing listings keep NULL, which the
-- site shows as "Not Specified". The API stores NULL wherever a detail does not apply.

-- Rental terms (houses for rent only).
ALTER TABLE properties ADD COLUMN available_from TEXT CHECK(available_from IS NULL OR available_from GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]');
ALTER TABLE properties ADD COLUMN deposit_minor INTEGER CHECK(deposit_minor IS NULL OR (deposit_minor >= 0 AND deposit_minor <= 100000000000));
ALTER TABLE properties ADD COLUMN tenant_preference TEXT CHECK(tenant_preference IS NULL OR tenant_preference IN ('FAMILY','BACHELORS','ANYONE'));
ALTER TABLE properties ADD COLUMN pets_allowed INTEGER CHECK(pets_allowed IS NULL OR pets_allowed IN (0,1));

-- Building details (houses, for sale or rent).
ALTER TABLE properties ADD COLUMN property_age TEXT CHECK(property_age IS NULL OR property_age IN ('UNDER_1','1_5','5_10','10_PLUS'));
ALTER TABLE properties ADD COLUMN floor_number INTEGER CHECK(floor_number IS NULL OR floor_number BETWEEN 0 AND 50);
ALTER TABLE properties ADD COLUMN parking TEXT CHECK(parking IS NULL OR parking IN ('NONE','BIKE','CAR_BIKE'));
-- Comma-separated subset of LIFT,CCTV,GEYSER,POWER_BACKUP in that fixed order.
ALTER TABLE properties ADD COLUMN amenities TEXT CHECK(amenities IS NULL OR (length(amenities) BETWEEN 4 AND 40 AND amenities NOT GLOB '*[^A-Z_,]*'));

-- Nearby places (houses and land): JSON object of place -> distance in km,
-- e.g. {"BUS_STOP":0.5,"HOSPITAL":2}. Keys: BUS_STOP, BUS_DEPOT, HOSPITAL, RAILWAY_STATION, SHOPPING_MALL.
ALTER TABLE properties ADD COLUMN nearby TEXT CHECK(nearby IS NULL OR (length(nearby) <= 200 AND json_valid(nearby)));

CREATE INDEX IF NOT EXISTS idx_properties_rent_terms ON properties(state, purpose, tenant_preference, pets_allowed);
