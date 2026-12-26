This is the modified openGym 1.4.7 browser client for Pulse. It is licensed under AGPL v3. See LICENSE and NOTICE.md.
Upstream revision 1160bc003c7f568482331a089dcba18e6a472036. Modified on 2026-12-26.

From frontend/ with Node 22.23.1, run npm ci --ignore-scripts followed by npm run build.
Serve dist/index.html, dist/assets and dist/guides under /gym/ on an HTTPS host. Serve source.html,
LICENSE as license.txt, NOTICE.md as notices.txt and this source archive as source.tar.gz alongside it.
Do not install the upstream service worker or manifest. The compiled catalogue and guides are included.
For the web adapter, use the host's cookie session. GET /api/gym/me returns {user:{id,name}}.
All subsequent requests include X-Gym-Owner with the same id. GET /api/gym/config returns
{signed_in:true, allow_guest:false, coach:null}. GET /api/gym/data returns {state, rev, wid}
(null, 0, null for new profiles), GET /api/gym/data/rev returns {rev,wid}. PUT /api/gym/data
accepts {state,labels,baseRev,baseWid}, returns {rev,wid} on success or the current read response
with HTTP 409 on a conflicting revision. Field-level merging happens in the client.
Pulse changes are recorded in prepare.mjs, entry.js and bridge.jsx. The source tree is already patched.
The host service is independent and does not link the browser program.

The Pulse relay uses /api/gym/live with the same owner header. GET retrieves handoff status.
POST offers a synced workout (action offer, rev and workoutId) or cancels it (action cancel and
transfer). A finished session is returned on the next data pull. Without the relay the normal
Gym player still works on the phone.
