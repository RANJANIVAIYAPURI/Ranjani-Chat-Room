from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from datetime import datetime
from typing import Dict, Set
import aiomysql
import os

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

rooms: Dict[str, Set[str]] = {}
connections: Dict[str, Dict[str, WebSocket]] = {}
typing_users: Dict[str, Set[str]] = {}

DB_CONFIG = {
    "host": os.getenv("DB_HOST", "localhost"),
    "port": int(os.getenv("DB_PORT", 3306)),
    "user": os.getenv("DB_USER", "root"),
    "password": os.getenv("DB_PASSWORD", ""),
    "db": os.getenv("DB_NAME", "chatroom"),
    "autocommit": True,
}

async def get_db():
    try:
        conn = await aiomysql.connect(**DB_CONFIG)
        return conn
    except Exception:
        return None

async def init_db():
    conn = await get_db()
    if not conn:
        print("⚠️  MySQL not available — running in memory-only mode")
        return
    async with conn.cursor() as cur:
        await cur.execute("""
            CREATE TABLE IF NOT EXISTS messages (
                id INT AUTO_INCREMENT PRIMARY KEY,
                room_name VARCHAR(100) NOT NULL,
                username VARCHAR(100) NOT NULL,
                message TEXT NOT NULL,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_room (room_name),
                INDEX idx_timestamp (timestamp)
            )
        """)
    conn.close()
    print("✅  MySQL connected successfully")

async def save_message(room: str, username: str, message: str):
    conn = await get_db()
    if not conn:
        return
    async with conn.cursor() as cur:
        await cur.execute(
            "INSERT INTO messages (room_name, username, message) VALUES (%s, %s, %s)",
            (room, username, message)
        )
    conn.close()

async def get_messages(room: str, limit: int = 100):
    conn = await get_db()
    if not conn:
        return []
    async with conn.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(
            "SELECT username, message, timestamp FROM messages WHERE room_name=%s ORDER BY timestamp ASC LIMIT %s",
            (room, limit)
        )
        rows = await cur.fetchall()
    conn.close()
    return rows

async def send_to_user(room: str, username: str, data: dict):
    """Send message to a specific user in a room"""
    if room in connections and username in connections[room]:
        try:
            await connections[room][username].send_json(data)
        except Exception:
            await remove_user(room, username)

async def broadcast_to_room(room: str, data: dict, exclude: str = None):
    """Send to all users in a room, optionally excluding one"""
    if room not in connections:
        return
    dead = []
    for uname, ws in connections[room].items():
        if uname == exclude:
            continue
        try:
            await ws.send_json(data)
        except Exception:
            dead.append(uname)
    for u in dead:
        await remove_user(room, u)

async def broadcast_room_state(room: str):
    users = list(rooms.get(room, []))
    active_rooms = list(rooms.keys())
    typing = list(typing_users.get(room, []))
    await broadcast_to_room(room, {
        "type": "room_state",
        "users": users,
        "active_rooms": active_rooms,
        "typing": typing,
        "room": room,
    })

async def broadcast_active_rooms_to_all():
    """Update active rooms list for ALL connected users across all rooms"""
    active_rooms = list(rooms.keys())
    for room, user_conns in connections.items():
        for uname, ws in user_conns.items():
            try:
                await ws.send_json({
                    "type": "active_rooms_update",
                    "active_rooms": active_rooms,
                })
            except Exception:
                pass

async def remove_user(room: str, username: str):
    if room in rooms:
        rooms[room].discard(username)
        if not rooms[room]:
            del rooms[room]
    if room in connections:
        connections[room].pop(username, None)
        if not connections[room]:
            del connections[room]
    if room in typing_users:
        typing_users[room].discard(username)

@app.on_event("startup")
async def startup():
    await init_db()

@app.get("/rooms")
async def get_rooms():
    return {"rooms": list(rooms.keys())}

@app.get("/all-rooms")
async def get_all_rooms():
    """All rooms from DB + currently active rooms"""
    db_rooms = []
    conn = await get_db()
    if conn:
        async with conn.cursor() as cur:
            await cur.execute("SELECT DISTINCT room_name FROM messages ORDER BY room_name")
            rows = await cur.fetchall()
            db_rooms = [r[0] for r in rows]
        conn.close()
    all_rooms = list(set(db_rooms + list(rooms.keys())))
    return {"rooms": sorted(all_rooms)}

@app.websocket("/ws/{room}/{username}")
async def websocket_endpoint(websocket: WebSocket, room: str, username: str):
    await websocket.accept()

    if room not in rooms:
        rooms[room] = set()
    if room not in connections:
        connections[room] = {}
    if room not in typing_users:
        typing_users[room] = set()

    rooms[room].add(username)
    connections[room][username] = websocket

    now = datetime.now().strftime("%I:%M:%S %p")

    # Send message history from DB
    history = await get_messages(room)
    await websocket.send_json({
        "type": "history",
        "messages": [
            {
                "username": m["username"],
                "message": m["message"],
                "timestamp": m["timestamp"].strftime("%I:%M:%S %p") if hasattr(m["timestamp"], "strftime") else str(m["timestamp"])
            }
            for m in history
        ]
    })

    # Send room state to the joining user
    await websocket.send_json({
        "type": "room_state",
        "users": list(rooms[room]),
        "active_rooms": list(rooms.keys()),
        "typing": list(typing_users[room]),
        "room": room,
    })

    # ✅ Tell the joining user themselves they joined
    await websocket.send_json({
        "type": "activity",
        "text": f"You joined room '{room}'",
        "timestamp": now
    })

    # ✅ Tell everyone ELSE in the room that this user joined
    await broadcast_to_room(room, {
        "type": "activity",
        "text": f"{username} joined the room",
        "timestamp": now
    }, exclude=username)

    # Update user list for everyone else
    await broadcast_to_room(room, {
        "type": "room_state",
        "users": list(rooms[room]),
        "active_rooms": list(rooms.keys()),
        "typing": list(typing_users[room]),
        "room": room,
    }, exclude=username)

    # Update active rooms for all users in all rooms
    await broadcast_active_rooms_to_all()

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")

            if msg_type == "message":
                message = data.get("message", "")
                timestamp = datetime.now().strftime("%I:%M:%S %p")

                await save_message(room, username, message)
                typing_users[room].discard(username)

                # Send message to all other users in room
                await broadcast_to_room(room, {
                    "type": "message",
                    "username": username,
                    "message": message,
                    "timestamp": timestamp,
                }, exclude=username)

                # Send message back to sender marked as self
                await websocket.send_json({
                    "type": "message",
                    "username": username,
                    "message": message,
                    "timestamp": timestamp,
                    "self": True,
                })

                # ✅ Activity: sender sees "You sent a message"
                await websocket.send_json({
                    "type": "activity",
                    "text": f'You sent: "{message}"',
                    "timestamp": timestamp,
                })

                # ✅ Activity: others see "username sent a message"
                await broadcast_to_room(room, {
                    "type": "activity",
                    "text": f'{username} sent: "{message}"',
                    "timestamp": timestamp,
                }, exclude=username)

                # Update room state for everyone
                await broadcast_room_state(room)

            elif msg_type == "typing":
                is_typing = data.get("typing", False)
                if is_typing:
                    typing_users[room].add(username)
                else:
                    typing_users[room].discard(username)

                # ✅ Typing activity: only to others in same room
                await broadcast_to_room(room, {
                    "type": "activity",
                    "text": f"{username} is typing..." if is_typing else f"{username} stopped typing",
                    "timestamp": datetime.now().strftime("%I:%M:%S %p"),
                }, exclude=username)

                await broadcast_to_room(room, {
                    "type": "typing",
                    "username": username,
                    "typing": is_typing,
                    "typing_users": list(typing_users[room]),
                }, exclude=username)

    except WebSocketDisconnect:
        await remove_user(room, username)
        now = datetime.now().strftime("%I:%M:%S %p")

        # ✅ Tell remaining users in same room that this user left
        await broadcast_to_room(room, {
            "type": "activity",
            "text": f"{username} left the room",
            "timestamp": now
        })

        await broadcast_to_room(room, {
            "type": "room_state",
            "users": list(rooms.get(room, [])),
            "active_rooms": list(rooms.keys()),
            "typing": list(typing_users.get(room, [])),
            "room": room,
        })

        await broadcast_active_rooms_to_all()

    except Exception:
        await remove_user(room, username)
        await broadcast_active_rooms_to_all()