CREATE TABLE property_image_data (
  image_id TEXT PRIMARY KEY REFERENCES property_images(id) ON DELETE CASCADE,
  data BLOB NOT NULL CHECK(length(data) <= 1500000),
  created_at TEXT NOT NULL
);
