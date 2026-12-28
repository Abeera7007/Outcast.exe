# outcast.exe
Normal is overrated.

Social network: React, TypeScript, Tailwind, Express, MongoDB, Socket.IO.

## Run (Node 22+, local MongoDB)
    cp .env.example server/.env    # set JWT_SECRET
    cd server && npm install && npm run dev
    cd client && npm install && npm run dev    # http://localhost:5173

Use two different browser windows to see live updates.

## API (all under /api, Bearer token except auth)
POST auth/register, auth/login; GET/POST posts; DELETE posts/:id; POST posts/:id/like, posts/:id/comments;
GET people; POST friends/:id/request, requests/:id/accept|reject; DELETE friends/:id;
PATCH settings, profile (multipart); GET users/:id; POST/DELETE users/:id/block; GET notifications; POST notifications/read

## Socket events (JWT in handshake)
`feed`: refetch posts. `notify`: new notification text.

## Status
Type-check and build pass. Not yet run against a database. No automated tests yet.
Media is stored locally in server/uploads; file URLs are unguessable but not access-controlled.
