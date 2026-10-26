ALTER TABLE properties ADD COLUMN land_type TEXT CHECK(land_type IN ('RESIDENTIAL','AGRICULTURAL','COMMERCIAL'));
ALTER TABLE properties ADD COLUMN road_access TEXT CHECK(road_access IN ('PUBLIC_ROAD','PRIVATE_ROAD','NO_ACCESS','UNKNOWN'));
ALTER TABLE properties ADD COLUMN road_width_ft REAL CHECK(road_width_ft>0 AND road_width_ft<=1000);
ALTER TABLE properties ADD COLUMN plot_length_ft REAL CHECK(plot_length_ft>0 AND plot_length_ft<=100000);
ALTER TABLE properties ADD COLUMN plot_width_ft REAL CHECK(plot_width_ft>0 AND plot_width_ft<=100000);
ALTER TABLE properties ADD COLUMN land_facing TEXT CHECK(land_facing IN ('NORTH','NORTH_EAST','EAST','SOUTH_EAST','SOUTH','SOUTH_WEST','WEST','NORTH_WEST'));
ALTER TABLE properties ADD COLUMN land_open_sides INTEGER CHECK(land_open_sides BETWEEN 1 AND 4);
ALTER TABLE properties ADD COLUMN land_open_directions TEXT;
ALTER TABLE properties ADD COLUMN boundary_type TEXT CHECK(boundary_type IN ('NONE','WALL','FENCING','BOTH','UNKNOWN'));
ALTER TABLE properties ADD COLUMN approval_status TEXT CHECK(approval_status IN ('DTCP','CMDA','OTHER','NOT_APPROVED','UNKNOWN'));
ALTER TABLE properties ADD COLUMN electricity_status TEXT CHECK(electricity_status IN ('AVAILABLE','NEARBY','NOT_AVAILABLE','UNKNOWN'));
ALTER TABLE properties ADD COLUMN water_status TEXT CHECK(water_status IN ('AVAILABLE','NEARBY','NOT_AVAILABLE','UNKNOWN'));
ALTER TABLE properties ADD COLUMN land_area_value REAL CHECK(land_area_value>0);
ALTER TABLE properties ADD COLUMN land_area_unit TEXT CHECK(land_area_unit IN ('SQFT','CENTS','ACRES'));
CREATE INDEX idx_land_type_access ON properties(property_type,state,land_type,road_access);

-- Enforce the existing maximum even when two uploads arrive simultaneously.
CREATE TRIGGER property_photo_limit BEFORE INSERT ON property_images
WHEN NEW.status!='DELETED' AND (SELECT COUNT(*) FROM property_images WHERE property_id=NEW.property_id AND status!='DELETED')>=MIN(10,COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='max_property_images'),10))
BEGIN SELECT RAISE(ABORT,'PHOTO_LIMIT'); END;
