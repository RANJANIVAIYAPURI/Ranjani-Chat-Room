# NexChat — Real-time Chat Room App

A full-stack chat room app built with:
- **Frontend**: React + Vite
- **Backend**: Python FastAPI + WebSockets
- **Database**: MySQL (optional — works in memory-only mode without it)

---

## Project Structure

```
chatroom/
├── backend/
│   ├── main.py           # FastAPI WebSocket server
│   ├── requirements.txt  # Python dependencies
│   └── schema.sql        # MySQL schema
└── frontend/
    ├── src/
    │   ├── App.jsx       # Main React component
    │   ├── App.css       # Styles
    │   └── main.jsx      # Entry point
    ├── index.html
    ├── package.json
    └── vite.config.js
```

---

## Setup

### 1. MySQL (optional)

```sql
-- In MySQL shell:
source backend/schema.sql
```

### 2. Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt

# Set environment variables (optional — defaults to localhost)
export DB_HOST=localhost
export DB_PORT=3306
export DB_USER=root
export DB_PASSWORD=yourpassword
export DB_NAME=chatroom

uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

> If MySQL isn't running, the server still works — messages won't persist across restarts.

### 3. Frontend

```bash
cd frontend
npm install

# Copy env file and set your backend URLs
cp .env.example .env
# Edit .env if backend is on a different host

npm run dev
```

Open http://localhost:5173

---

## Features

- **Join any room** by typing a room name — rooms are created on the fly
- **Real-time messaging** via WebSockets
- **Live user list** — see who's in the room
- **Active rooms panel** — see all rooms with active users
- **Activity log** — join/leave/send events with timestamps
- **Typing indicators** — see when others are typing
- **Message history** — loads last 50 messages from MySQL on join
- **Multiple rooms** — open multiple tabs to test

---

## Environment Variables

| Variable       | Default     | Description          |
|----------------|-------------|----------------------|
| `DB_HOST`      | `localhost` | MySQL host           |
| `DB_PORT`      | `3306`      | MySQL port           |
| `DB_USER`      | `root`      | MySQL user           |
| `DB_PASSWORD`  | *(empty)*   | MySQL password       |
| `DB_NAME`      | `chatroom`  | MySQL database name  |

Frontend (`.env`):

| Variable        | Default                    |
|-----------------|----------------------------|
| `VITE_WS_URL`   | `ws://localhost:8000`      |
| `VITE_API_URL`  | `http://localhost:8000`    |

---

## Deployment

For production (e.g. Render, Railway, Fly.io):

**Backend**: Deploy as a web service running:
```
uvicorn main:app --host 0.0.0.0 --port $PORT
```

**Frontend**: Set `VITE_WS_URL` and `VITE_API_URL` to your backend URL, then:
```
npm run build
```
Serve the `dist/` folder via Nginx or any static host.
# Ranjani-Chat-Room
