-- 1. Turn on PostGIS (crucial for map coordinates!)
CREATE EXTENSION IF NOT EXISTS postgis;


CREATE TABLE routes (
    route_id VARCHAR(20) PRIMARY KEY,
    route_name VARCHAR(100) NOT NULL,
    first_trip_time TIME NOT NULL,
    last_trip_time TIME NOT NULL,
    base_fare DECIMAL(5,2) NOT NULL,
    per_km_rate DECIMAL(5,2) NOT NULL,
    status VARCHAR(20) DEFAULT 'active',
    geom GEOGRAPHY(LINESTRING, 4326),
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS routes_geom_idx ON routes USING GIST (geom);

-- 3. Landmarks & Stops Table (Stores terminals, malls, and stops with GPS points)
CREATE TABLE landmarks (
    landmark_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    landmark_name VARCHAR(150) NOT NULL,
    category VARCHAR(50) DEFAULT 'landmark',
    location GEOGRAPHY(POINT, 4326) NOT NULL,
    is_popular BOOLEAN DEFAULT false,
    created_at TIMESTAMP DEFAULT NOW()
);

-- 4. Route Stop Sequence (Connects stops to specific routes in order)
CREATE TABLE route_landmarks (
    sequence_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    route_id VARCHAR(20) REFERENCES routes(route_id),
    landmark_id UUID REFERENCES landmarks(landmark_id),
    stop_order INT NOT NULL,
    distance_from_origin DECIMAL(6,2) NOT NULL,
    UNIQUE(route_id, stop_order)
);

-- 5. Users Table
CREATE TABLE users (
    user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    discount_type VARCHAR(20) DEFAULT 'none', -- none, student, senior, pwd
    created_at TIMESTAMP DEFAULT NOW()
);

-- 6. User Bookmarks Table
CREATE TABLE user_bookmarks (
    bookmark_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(user_id),
    origin_stop_id UUID REFERENCES landmarks(landmark_id),
    dest_stop_id UUID REFERENCES landmarks(landmark_id),
    label VARCHAR(100) NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
);