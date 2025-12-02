// src/App.jsx
import React, { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Routes, Route, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client'; // named import recommended for v4+
import HomePage from './pages/HomePage';
import TeacherDashboard from './pages/TeacherDashboard';
import StudentDashboard from './pages/StudentDashboard';
import ChatWidget from './components/ChatWidget';

// Actions from your slices (assumes these exist)
import {
  setPoll,
  updateTimer,
  pollAnswered,
  pollEnded,
  setSocket,
  setConnectedUsers,
  setUserList
} from './store/pollSlice';
import { addMessage } from './store/chatSlice';

function App() {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  // Pull socket reference and user info from redux
  const socket = useSelector((state) => state.poll.socket);
  const { userId, userName, role, isAuthenticated } = useSelector((state) => state.user);

  // 1) Initialize socket once (no listeners here)
  useEffect(() => {
    if (socket) return; // already initialized

    // use REACT_APP_BACKEND_URL (recommended) or fall back to localhost:5000
    const backendUrl = process.env.REACT_APP_BACKEND_URL || process.env.REACT_APP_SOCKET_URL || 'http://localhost:5000';

    const newSocket = io(backendUrl, {
      transports: ['websocket'], // force websocket transport for stability
      withCredentials: true
    });

    // store socket reference in redux so other parts of app can use it
    dispatch(setSocket(newSocket));

    // On connect: join as guest only if not authenticated
    newSocket.on('connect', () => {
      console.log('Socket connected:', newSocket.id);

      if (!isAuthenticated) {
        // Emit a guest join so the server has a placeholder user
        newSocket.emit('join', {
          userId: `guest-${newSocket.id}`,
          userName: 'Guest',
          role: 'guest'
        });
      } else {
        // If already authenticated in redux (rare on fresh load), send join with real info
        newSocket.emit('join', { userId, userName: userName || 'Guest', role: role || 'guest' });
      }
    });

    // If socket fails to connect, log the error for debugging
    newSocket.on('connect_error', (err) => {
      console.error('Socket connect_error:', err);
    });

    // Cleanup when component unmounts or if app re-initializes socket for some reason
    return () => {
      try {
        newSocket.removeAllListeners();
        newSocket.disconnect();
      } catch (e) {
        // ignore if already disconnected
      }
    };
    // Intentionally no deps except dispatch to create only once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch]);

  // 2) Attach event listeners whenever socket becomes available
  useEffect(() => {
    if (!socket) return;

    // Helper to safely attach listeners
    const handlePollCreated = (pollData) => dispatch(setPoll({ ...pollData, isActive: true }));
    const handleTimerUpdate = (payload) => {
      // payload may be { pollId, timeLeft } or just a number depending on backend
      if (typeof payload === 'object' && payload !== null) {
        dispatch(updateTimer(payload.timeLeft ?? payload.timer ?? 0));
      } else {
        dispatch(updateTimer(payload));
      }
    };
    const handlePollAnswered = (data) => dispatch(pollAnswered(data));
    const handlePollEnded = (data) => dispatch(pollEnded(data));
    const handleUsersUpdate = (payload) => dispatch(setConnectedUsers(payload.connectedCount ?? payload));
    const handleUsersList = (payload) => dispatch(setUserList(payload.users ?? payload));
    const handleChatMessage = (message) => dispatch(addMessage(message));
    const handleRemoved = () => {
      // notify user and navigate home
      alert('You have been removed by the teacher.');
      navigate('/');
    };

    socket.on('poll-created', handlePollCreated);
    socket.on('timer-update', handleTimerUpdate);
    socket.on('poll-answered', handlePollAnswered);
    socket.on('poll-ended', handlePollEnded);
    socket.on('users-update', handleUsersUpdate);
    socket.on('users-list', handleUsersList);
    socket.on('chat-message', handleChatMessage);
    socket.on('removed-by-teacher', handleRemoved);

    // Cleanup just the listeners we attached
    return () => {
      socket.off('poll-created', handlePollCreated);
      socket.off('timer-update', handleTimerUpdate);
      socket.off('poll-answered', handlePollAnswered);
      socket.off('poll-ended', handlePollEnded);
      socket.off('users-update', handleUsersUpdate);
      socket.off('users-list', handleUsersList);
      socket.off('chat-message', handleChatMessage);
      socket.off('removed-by-teacher', handleRemoved);
    };
  }, [socket, dispatch, navigate]);

  // 3) Re-send join when user authenticates or when user info changes
  useEffect(() => {
    if (!socket) return;
    if (isAuthenticated) {
      socket.emit('join', { userId, userName: userName || 'Guest', role: role || 'guest' });
    }
    // If the user logs out you might want to emit a leave event — optional.
  }, [socket, isAuthenticated, userId, userName, role]);

  return (
    <div className="App">
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/teacher" element={<TeacherDashboard />} />
        <Route path="/student" element={<StudentDashboard />} />
      </Routes>

      {/* Chat widget at app-level */}
      <ChatWidget />
    </div>
  );
}

export default App;
