outcast.exe

Normal is overrated.

A social network for people who never really got the memo about being normal.

Outcast.exe is a full-stack social platform built around connecting people, sharing thoughts, and keeping conversations alive. Think posts, profiles, friendships, notifications, and real-time updates, all in one place.

What's inside?

- Your feed: Share posts, explore what others are saying, like and comment.
- People & connections: Discover people, send friend requests, accept or reject requests, and manage your connections.
- Profiles: Make your space yours with profile updates and settings.
- Real-time updates: Socket.IO keeps the experience connected across browser windows.
- Notifications: Stay in the loop when something happens.
- Privacy controls: Block users and manage your interactions.

The tech behind the chaos

Layer| Technology
Frontend| React, TypeScript, Vite
Styling| Tailwind CSS, custom CSS
Backend| Node.js, Express, TypeScript
Database| MongoDB, Mongoose
Real-time| Socket.IO
Authentication| JWT, bcryptjs
Validation| Zod
Uploads| Multer
Security| Helmet, CORS, rate limiting

Run (Node 22+, local MongoDB)

cp .env.example server/.env    # set JWT_SECRET
cd server && npm install && npm run dev
cd client && npm install && npm run dev    # http://localhost:5173

Use two different browser windows to see live updates.

API

All endpoints are under "/api". Authentication is required except for auth endpoints. Protected routes use a Bearer token.

Method| Endpoint| What it does
POST| "auth/register"| Create an account
POST| "auth/login"| Log in
GET / POST| "posts"| View and create posts
DELETE| "posts/:id"| Delete a post
POST| "posts/:id/like"| Like a post
POST| "posts/:id/comments"| Comment on a post
GET| "people"| Discover people
POST| "friends/:id/request"| Send a friend request
POST| "requests/:id/accept"| Accept a request
POST| "requests/:id/reject"| Reject a request
DELETE| "friends/:id"| Remove a friend
PATCH| "settings"| Update settings
PATCH| "profile"| Update profile (multipart)
GET| "users/:id"| View a user
POST / DELETE| "users/:id/block"| Block or unblock a user
GET| "notifications"| View notifications
POST| "notifications/read"| Mark notifications as read

Real-time events

Socket.IO uses a JWT supplied in the handshake.

- "feed" — tells clients to refetch posts.
- "notify" — delivers new notification text.

Current status

- [x] Type-checking passes
- [x] Build passes
- [ ] Database integration testing
- [ ] Automated tests

A quick heads-up: Media is currently stored locally in "server/uploads". File URLs are unguessable, but access is not independently controlled.

What's next?

More testing, stronger media access controls, and plenty of room to grow.

---

Built for the outcasts, the overthinkers, and everyone who thinks normal is a little overrated.