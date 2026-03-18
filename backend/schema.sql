-- MySQL schema for NexChat
-- Run this once to set up the database

CREATE DATABASE IF NOT EXISTS chatroom;
USE chatroom;

CREATE TABLE IF NOT EXISTS messages (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    room_name   VARCHAR(100) NOT NULL,
    username    VARCHAR(100) NOT NULL,
    message     TEXT NOT NULL,
    timestamp   DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_room (room_name),
    INDEX idx_timestamp (timestamp)
);

--  export DB_HOST=localhost DB_USER=root DB_PASSWORD=2003 DB_NAME=chatroom
