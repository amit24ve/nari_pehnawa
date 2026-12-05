from pymongo import MongoClient
from app.config import mongodb_url, mongo_db

# Global database client
_client: MongoClient = None
_database = None


def ensure_performance_indexes(db):
    """Idempotently create non-blocking indexes for hot storefront & admin queries."""
    index_specs = [
        ("products", [("is_active", 1), ("created_at", -1)]),
        ("products", [("category", 1), ("is_active", 1)]),
        ("products", [("deal_type", 1), ("bogo_end_date", 1)]),
        ("products", [("seller_id", 1)]),
        ("categories", [("is_active", 1), ("display_order", 1)]),
        ("advertisements", [("is_active", 1), ("order", 1)]),
        ("warehouses", [("pickup_location", 1)]),
        ("warehouses", [("is_default", -1)]),
        ("admin_settings", [("key", 1)]),
        ("orders", [("created_at", -1)]),
    ]
    for coll_name, keys in index_specs:
        try:
            db[coll_name].create_index(keys, background=True)
        except Exception as idx_err:
            print(f"[DB Index] Note on {coll_name}: {idx_err}")


def connect_to_database():
    """Connect to MongoDB"""
    global _client, _database
    _client = MongoClient(
        mongodb_url,
        maxPoolSize=50,
        minPoolSize=5,
        serverSelectionTimeoutMS=5000,
        connectTimeoutMS=5000,
    )
    _database = _client[mongo_db]
    ensure_performance_indexes(_database)
    print(f"Connected to MongoDB: {mongo_db}")
    return _database


def close_database_connection():
    """Close MongoDB connection"""
    global _client
    if _client:
        _client.close()
        print("Closed MongoDB connection")


def get_database():
    """Get database instance"""
    global _database
    if _database is None:
        connect_to_database()
    return _database

