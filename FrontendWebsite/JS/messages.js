import { chat, getAccessToken, getUser, handleAPIError } from './api.js';
import { API_BASE_URL } from './config.js';
import { requireAuthenticatedPage } from './session.js';
import { escapeHTML, getInitials, renderEmptyState, showError } from './ui.js';

await requireAuthenticatedPage({
  allowAdmin: false,
  unauthorizedRedirectTo: '/admin.html',
});

let currentConversation = null;
let currentRoom = null;
let currentMessages = [];
let socket = null;
let conversations = [];
let filteredConversations = [];

const currentUser = getUser();

const conversationList = document.getElementById('conversationList');
const emptyConversations = document.getElementById('emptyConversations');
const conversationSearch = document.getElementById('conversationSearch');

const chatMessages = document.getElementById('chatMessages');
const chatHeader = document.getElementById('chatHeader');
const chatName = document.getElementById('chatName');
const chatEmpty = document.getElementById('chatEmpty');
const chatComposer = document.getElementById('chatComposer');
const chatInput = document.getElementById('chatInput');
const sendButton = document.getElementById('chatSendBtn');

let initialized = false;

function getWebSocketUrl() {
  const token = getAccessToken();

  const wsBase = API_BASE_URL.replace(/^http:/, 'ws:')
    .replace(/^https:/, 'wss:')
    .replace(/\/api$/, '');

  return `${wsBase}/chat?token=${encodeURIComponent(token)}`;
}

function sendJson(payload) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify(payload));
}

function joinRoom(bookingId) {
  const nextRoom = `booking:${bookingId}`;

  if (
    currentRoom &&
    currentRoom !== nextRoom &&
    socket?.readyState === WebSocket.OPEN
  ) {
    sendJson({ type: 'leave', room: currentRoom });
  }

  currentRoom = nextRoom;

  if (socket?.readyState === WebSocket.OPEN) {
    sendJson({ type: 'join', room: currentRoom });
  }
}

function handleSocketMessage(event) {
  let data;
  try {
    data = JSON.parse(event.data);
  } catch {
    return;
  }

  if (data.type === 'message' && data.room === currentRoom) {
    const message = data.data;
    currentMessages = [...currentMessages, message];
    renderMessages(currentMessages);
    loadConversations().catch(() => {});
    return;
  }

  if (data.type === 'system') {
    return;
  }
}

function connectWebSocket() {
  if (socket && socket.readyState === WebSocket.OPEN) return;
  if (socket && socket.readyState === WebSocket.CONNECTING) return;

  socket = new WebSocket(getWebSocketUrl());

  socket.addEventListener('open', () => {
    if (currentRoom) {
      sendJson({ type: 'join', room: currentRoom });
    }
  });

  socket.addEventListener('message', handleSocketMessage);

  socket.addEventListener('close', () => {
    socket = null;
  });

  socket.addEventListener('error', () => {
    socket = null;
  });
}

async function init() {
  if (initialized) return;
  initialized = true;
  initializeComposer();
  initializeSearch();
  await loadConversations();
  connectWebSocket();
}

function bootstrap() {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
    return;
  }

  init().catch((error) => {
    const message = handleAPIError(error);
    conversationList.innerHTML = '';
    emptyConversations.innerHTML = renderEmptyState({
      title: 'Unable to load conversations',
      message,
      icon: 'default',
    });
    emptyConversations.classList.remove('hidden');
  });
}

async function loadConversations() {
  try {
    const res = await chat.getConversations();
    conversations = res.success ? res.data : [];
    filteredConversations = conversations;
    renderConversations();
  } catch (error) {
    const message = handleAPIError(error);
    conversationList.innerHTML = '';
    emptyConversations.innerHTML = renderEmptyState({
      title: 'Unable to load conversations',
      message,
      icon: 'default',
    });
    emptyConversations.classList.remove('hidden');
  }
}

function renderConversations() {
  if (!filteredConversations.length) {
    conversationList.innerHTML = '';
    emptyConversations.innerHTML = renderEmptyState({
      title: conversations.length
        ? 'No conversations match your search'
        : 'No conversations yet',
      message: conversations.length
        ? 'Try a different keyword to find the conversation you need.'
        : 'Your booking conversations will appear here.',
      icon: 'search',
    });
    emptyConversations.classList.remove('hidden');
    return;
  }

  emptyConversations.classList.add('hidden');
  conversationList.innerHTML = filteredConversations
    .map((conversation) => conversationTemplate(conversation))
    .join('');

  conversationList
    .querySelectorAll('[data-conversation-id]')
    .forEach((item) => {
      item.addEventListener('click', () => {
        const conversation = conversations.find(
          (entry) => entry.id === item.dataset.conversationId
        );
        if (conversation) openConversation(conversation);
      });
    });
}

function conversationTemplate(conversation) {
  const latestMessage =
    conversation.latestMessage?.content || conversation.activity;
  const date = conversation.latestMessage?.createdAt || conversation.date;
  const selected = currentConversation?.id === conversation.id;

  return `
    <li>
      <button class="conversation-item ${selected ? 'active' : ''}" type="button" data-conversation-id="${conversation.id}">
        <span class="conversation-avatar">${getInitials(conversation.title)}</span>
        <span class="conversation-main">
          <span class="conversation-name">${escapeHTML(conversation.title)}</span>
          <span class="conversation-preview">${escapeHTML(latestMessage || 'No messages yet')}</span>
        </span>
        <span class="conversation-date">${formatDate(date)}</span>
      </button>
    </li>
  `;
}

async function openConversation(conversation) {
  currentConversation = conversation;
  currentMessages = [];

  renderConversations();

  chatEmpty.classList.add('hidden');
  chatHeader.classList.remove('hidden');
  chatMessages.classList.remove('hidden');
  chatComposer.classList.remove('hidden');
  chatName.textContent = conversation.title;

  await loadMessages(conversation.bookingId);
  if (!socket) connectWebSocket();
  joinRoom(conversation.bookingId);
}

async function loadMessages(bookingId) {
  try {
    const res = await chat.getHistory(bookingId);
    const messages = res.success ? res.data : [];
    currentMessages = messages;
    renderMessages(messages);
  } catch (error) {
    chatMessages.innerHTML = renderEmptyState({
      title: 'Unable to load messages',
      message: handleAPIError(error),
      icon: 'default',
    });
  }
}

function renderMessages(messages) {
  if (!messages.length) {
    chatMessages.innerHTML = renderEmptyState({
      title: 'No messages yet',
      message: 'Start the conversation when you are ready.',
      icon: 'default',
    });
    return;
  }

  // More than 2 people can now be in a conversation (once a venue owner
  // accepts), so non-mine bubbles need a sender label to tell them apart.
  chatMessages.innerHTML = messages
    .map((message) => {
      const senderId = message.senderId?._id || message.senderId;
      const isMine = senderId === currentUser.id;
      const senderName = message.senderId?.fullName || 'Unknown';
      return `
        <div class="message-row ${isMine ? 'message-row--mine' : ''}">
          <div class="message-bubble">
            ${!isMine ? `<span class="message-sender-name">${escapeHTML(senderName)}</span>` : ''}
            <p>${escapeHTML(message.content)}</p>
            <span>${formatTime(message.createdAt)}</span>
          </div>
        </div>
      `;
    })
    .join('');

  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function initializeComposer() {
  sendButton.addEventListener('click', sendMessage);

  chatInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      sendMessage();
    }
  });
}

function initializeSearch() {
  conversationSearch.addEventListener('input', () => {
    const term = conversationSearch.value.trim().toLowerCase();

    filteredConversations = conversations.filter((conversation) => {
      return (
        conversation.title.toLowerCase().includes(term) ||
        conversation.activity.toLowerCase().includes(term)
      );
    });

    renderConversations();
  });
}

async function sendMessage() {
  const content = chatInput.value.trim();

  if (!content || !currentConversation?.bookingId) return;

  sendButton.disabled = true;

  try {
    if (socket?.readyState === WebSocket.OPEN && currentRoom) {
      sendJson({
        type: 'message',
        room: currentRoom,
        text: content,
      });
      chatInput.value = '';
    } else {
      await chat.send({
        bookingId: currentConversation.bookingId,
        content,
      });
      chatInput.value = '';
      await loadMessages(currentConversation.bookingId);
    }

    await loadConversations();
  } catch (error) {
    showError(handleAPIError(error));
  } finally {
    sendButton.disabled = false;
  }
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

window.addEventListener('beforeunload', () => {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.close();
  }
});

bootstrap();
