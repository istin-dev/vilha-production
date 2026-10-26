-- House-only details: which direction the house faces, and which of its sides are open
-- (not sharing a wall with a neighbour). Both are optional; existing listings keep NULL,
-- which the site shows as "Not Specified". Land (Plot) listings always store NULL.
ALTER TABLE properties ADD COLUMN facing TEXT CHECK(facing IS NULL OR facing IN ('NORTH','SOUTH','EAST','WEST'));

-- Comma-separated subset of FRONT,BACK,LEFT,RIGHT in that fixed order (e.g. 'FRONT,LEFT').
-- The API validates and normalises the value; the number of open sides is derived from it.
ALTER TABLE properties ADD COLUMN open_sides TEXT CHECK(open_sides IS NULL OR (length(open_sides) BETWEEN 4 AND 21 AND open_sides NOT GLOB '*[^A-Z,]*'));
