import os
import pymssql


def get_connection():
    server = os.getenv("DB_SERVER", "127.0.0.1")
    user = os.getenv("DB_USER", "kolya")
    password = os.getenv("DB_PASSWORD", "1337")
    database = os.getenv("DB_NAME", "shoeStore2")
    conn = pymssql.connect(server, user, password, database)
    return conn
