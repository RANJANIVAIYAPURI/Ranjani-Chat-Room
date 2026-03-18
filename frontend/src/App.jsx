import { useState, useEffect, useRef, useCallback } from "react";
import "./App.css";

const WS_BASE = import.meta.env.VITE_WS_URL || "ws://localhost:8000";
const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

export default function App() {
  const [name, setName] = useState("");
  const [chatRoom, setChatRoom] = useState("");
  const [roomChoice, setRoomChoice] = useState("");
  const [isNewRoom, setIsNewRoom] = useState(false);
  const [joined, setJoined] = useState(false);
  const [messages, setMessages] = useState([]);
  const [inputMsg, setInputMsg] = useState("");
  const [users, setUsers] = useState([]);
  const [activeRooms, setActiveRooms] = useState([]);
  const [activities, setActivities] = useState(["Welcome to the Chat App"]);
  const [typingUsers, setTypingUsers] = useState([]);
  const [knownRooms, setKnownRooms] = useState([]);

  const wsRef = useRef(null);
  const msgEndRef = useRef(null);
  const typingTimerRef = useRef(null);
  const nameRef = useRef("");

  // ── Fetch all known rooms from DB ──
  const fetchRooms = useCallback(() => {
    fetch(`${API_BASE}/all-rooms`)
      .then((r) => r.json())
      .then((d) => setKnownRooms(d.rooms || []))
      .catch(() => {});
  }, []);

  // ── On page load: fetch rooms + auto-rejoin if session exists ──
  useEffect(() => {
    fetchRooms();
    const savedName = localStorage.getItem("chat_name");
    const savedRoom = localStorage.getItem("chat_room");
    if (savedName && savedRoom) {
      // Auto-rejoin previous session
      connectWS(savedName, savedRoom);
    }
  }, []);

  useEffect(() => {
    msgEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const addActivity = useCallback((text) => {
    setActivities((prev) => [...prev.slice(-99), text]);
  }, []);

  const connectWS = (userName, roomName) => {
    nameRef.current = userName;
    setChatRoom(roomName);
    setName(userName);

    const ws = new WebSocket(
      `${WS_BASE}/ws/${encodeURIComponent(roomName)}/${encodeURIComponent(userName)}`
    );

    ws.onopen = () => {
      setJoined(true);
      // Save session so refresh works
      localStorage.setItem("chat_name", userName);
      localStorage.setItem("chat_room", roomName);
    };

    ws.onclose = () => {
      setJoined(false);
      addActivity("Disconnected — refresh to reconnect");
    };

    ws.onerror = () => addActivity("Connection error");

    ws.onmessage = (evt) => {
      const data = JSON.parse(evt.data);

      if (data.type === "history") {
        // Load all past messages from DB
        setMessages(
          data.messages.map((m) => ({
            ...m,
            self: m.username === nameRef.current,
          }))
        );
      } else if (data.type === "message") {
        setMessages((prev) => [
          ...prev,
          { ...data, self: data.self || data.username === nameRef.current },
        ]);
        setTypingUsers((prev) => prev.filter((u) => u !== data.username));
      } else if (data.type === "room_state") {
        setUsers(data.users || []);
        setActiveRooms(data.active_rooms || []);
        setTypingUsers(data.typing || []);
      } else if (data.type === "active_rooms_update") {
        setActiveRooms(data.active_rooms || []);
        // Also refresh known rooms from DB
        fetchRooms();
      } else if (data.type === "activity") {
        addActivity(data.text);
      } else if (data.type === "typing") {
        setTypingUsers(data.typing_users || []);
      }
    };

    wsRef.current = ws;
  };

  const joinRoom = () => {
    const room = isNewRoom ? chatRoom.trim() : roomChoice;
    if (!name.trim() || !room) return;
    connectWS(name.trim(), room);
  };

  const leaveRoom = () => {
    wsRef.current?.close();
    wsRef.current = null;
    localStorage.removeItem("chat_name");
    localStorage.removeItem("chat_room");
    setJoined(false);
    setMessages([]);
    setUsers([]);
    setActivities(["Welcome to the Chat App"]);
    setTypingUsers([]);
    setChatRoom("");
    setName("");
    fetchRooms(); // refresh rooms list on login page
  };

  const sendMessage = () => {
    if (!inputMsg.trim() || !wsRef.current) return;
    wsRef.current.send(JSON.stringify({ type: "message", message: inputMsg.trim() }));
    wsRef.current.send(JSON.stringify({ type: "typing", typing: false }));
    clearTimeout(typingTimerRef.current);
    setInputMsg("");
  };

  const handleKeyDown = (e) => { if (e.key === "Enter") sendMessage(); };
const handleTyping = (e) => {
  setInputMsg(e.target.value);
  if (!wsRef.current) return;

  // Only send typing:true ONCE (not on every keypress)
  if (!typingTimerRef.current) {
    wsRef.current.send(JSON.stringify({ type: "typing", typing: true }));
  }

  // Reset timer on every keystroke — stops after 2 seconds of no typing
  clearTimeout(typingTimerRef.current);
  typingTimerRef.current = setTimeout(() => {
    typingTimerRef.current = null;
    wsRef.current?.send(JSON.stringify({ type: "typing", typing: false }));
  }, 2000);
};

  const otherTyping = typingUsers.filter((u) => u !== name.trim());
  const allRooms = [...new Set([...knownRooms, ...activeRooms])];

  // ── LOGIN PAGE ──
  if (!joined) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h2 className="login-title">💬 Chat App</h2>

          <div className="login-field">
            <label>Your Name</label>
            <input
              type="text"
              placeholder="Enter your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="login-field">
            <label>Chat Room</label>
            <div className="room-toggle">
              <button
                className={`toggle-btn ${!isNewRoom ? "active" : ""}`}
                onClick={() => setIsNewRoom(false)}
              >
                Existing Room
              </button>
              <button
                className={`toggle-btn ${isNewRoom ? "active" : ""}`}
                onClick={() => setIsNewRoom(true)}
              >
                + New Room
              </button>
            </div>

            {!isNewRoom ? (
              allRooms.length === 0 ? (
                <p className="no-rooms-hint">No existing rooms yet. Create a new one!</p>
              ) : (
                <select
                  className="room-select"
                  value={roomChoice}
                  onChange={(e) => setRoomChoice(e.target.value)}
                >
                  <option value="">-- Select a room --</option>
                  {allRooms.map((r) => (
                    <option key={r} value={r}>
                      {r} {activeRooms.includes(r) ? "🟢 live" : ""}
                    </option>
                  ))}
                </select>
              )
            ) : (
              <input
                type="text"
                className="room-text-input"
                placeholder="Enter new room name"
                value={chatRoom}
                onChange={(e) => setChatRoom(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && joinRoom()}
              />
            )}
          </div>

          <button
            className="login-join-btn"
            onClick={joinRoom}
            disabled={
              !name.trim() ||
              (!isNewRoom && !roomChoice) ||
              (isNewRoom && !chatRoom.trim())
            }
          >
            Join Room →
          </button>
        </div>
      </div>
    );
  }

  // ── MAIN CHAT PAGE ──
  return (
    <div className="app">

      {/* TOP BAR */}
      <div className="topbar">
        <span className="tb-label">Name</span>
        <input className="tb-input" type="text" value={name} disabled />
        <span className="tb-label tb-label-room">Chat<br />Room</span>
        <input className="tb-input tb-input-room" type="text" value={chatRoom} disabled />
        <button className="leave-btn" onClick={leaveRoom}>Leave</button>
      </div>

      {/* BODY */}
      <div className="body">

        {/* SIDEBAR */}
        <div className="sidebar">

          <div className="panel">
            <div className="panel-title">Users in this room</div>
            <div className="panel-body">
              {users.map((u) => (
                <div key={u} className="list-item">
                  {u}{u === name ? " (you)" : ""}
                  {otherTyping.includes(u) && <span className="typing-hint"> typing…</span>}
                </div>
              ))}
            </div>
          </div>

          <div className="panel">
            <div className="panel-title">Active rooms</div>
            <div className="panel-body">
              {allRooms.map((r) => (
                <div key={r} className={`list-item ${r === chatRoom ? "current-room" : ""}`}>
                  {r}
                  {activeRooms.includes(r) && <span className="live-dot"> ●</span>}
                </div>
              ))}
            </div>
          </div>

          <div className="panel panel-activity">
            <div className="panel-title">Chat Activity & Info</div>
            <div className="panel-body">
              {activities.map((a, i) => (
                <div key={i} className="activity-line">{a}</div>
              ))}
            </div>
          </div>

        </div>

        {/* CHAT */}
        <div className="chat">
          <div className="messages">
            {messages.length === 0 && (
              <div className="empty-hint">No messages yet. Say something!</div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`bubble-wrap ${m.self ? "self" : "other"}`}>
                <div className="bubble-meta">
                  <span className="bubble-name">{m.self ? "You" : m.username}</span>
                  <span className="bubble-time">{m.timestamp}</span>
                </div>
                <div className="bubble">{m.message}</div>
              </div>
            ))}
            {otherTyping.length > 0 && (
              <div className="typing-indicator">{otherTyping.join(", ")} is typing…</div>
            )}
            <div ref={msgEndRef} />
          </div>
        </div>

      </div>

      {/* BOTTOM BAR */}
      <div className="bottombar">
        <span className="tb-label">Message</span>
        <input
          className="msg-input"
          type="text"
          placeholder="Your Message"
          value={inputMsg}
          onChange={handleTyping}
          onKeyDown={handleKeyDown}
        />
        <button className="send-btn" onClick={sendMessage} disabled={!inputMsg.trim()}>
          Send
        </button>
      </div>

    </div>
  );
}