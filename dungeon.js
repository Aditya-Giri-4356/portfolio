/* ==========================================================================
   Procedural Building Generator, Project Registry & BFS Pathfinding
   Creates randomized multi-room architectural floorplans with pitch-dark rooms.
   ========================================================================== */
(() => {
  'use strict';

  const GH = 'https://github.com/Aditya-Giri-4356';
  const repo = (name) => `${GH}/${name}`;

  const PROJECTS = [
    {
      id: 'termgps',
      name: 'TermGPS',
      sub: 'Turn-by-turn GPS',
      status: 'OPEN SOURCE · PYTHON',
      wip: false,
      accent: '#6fe7dd',
      icon: 'i-nav',
      tagline: 'Turn-by-turn navigation that lives entirely in your terminal.',
      desc: 'A cross-platform terminal GPS with a live co-pilot, movement detection, a radar map and six programmer themes. On macOS it taps native GPS; Windows and Linux fall back to IP geolocation.',
      features: [
        'Live co-pilot plus an auto-advancing turn list',
        'Radar map with route lines, markers and a signal meter',
        'Six themes: Matrix, Dracula, Monokai, Nord, Gruvbox and Solarized'
      ],
      stack: ['Python', 'Textual', 'Rich', '18 GitHub stars'],
      links: [{ label: 'View on GitHub', href: repo('termgps'), icon: 'i-github', primary: true }]
    },
    {
      id: 'hopchat',
      name: 'Hopchat',
      sub: 'Encrypted P2P chat',
      status: 'WIP · RUST',
      wip: true,
      accent: '#ff8fa3',
      icon: 'i-lock',
      tagline: 'Encrypted, offline chat that hops across the room.',
      desc: 'A peer-to-peer terminal messenger written in Rust. It talks over local networks, phone hotspots and Bluetooth LE without internet access, using X25519 key exchange, XChaCha20-Poly1305 encryption and Ed25519 identities.',
      features: [
        'Works offline over UDP, with Bluetooth LE transport',
        'X25519 key exchange plus XChaCha20-Poly1305 envelopes',
        'Ed25519 identities with a trust-on-first-use pin store'
      ],
      stack: ['Rust', 'Tokio', 'UDP', 'Bluetooth LE', '4 GitHub stars'],
      links: [{ label: 'Follow build on GitHub', href: repo('hopchat'), icon: 'i-github', primary: true }]
    },
    {
      id: 'fusion',
      name: 'FUSION-NOTES',
      sub: 'AI study PWA',
      status: 'LIVE · OPEN SOURCE',
      wip: false,
      accent: '#b69cff',
      icon: 'i-book',
      tagline: 'Messy notes in. Master study guides out.',
      desc: 'A Progressive Web App that fuses handwritten notes, textbook snippets and flowcharts into one AI-synthesized guide. Built for live study groups with LaTeX, Mermaid diagrams and offline support.',
      features: [
        'Gemini-powered synthesis of mixed study materials',
        'Live collaborators and shared activity streams',
        'LaTeX equations, Mermaid diagrams and five languages'
      ],
      stack: ['React 19', 'TypeScript', 'FastAPI', 'Supabase', 'Gemini'],
      links: [
        { label: 'Open live app', href: 'https://fusion-notes.netlify.app/', icon: 'i-external', primary: true },
        { label: 'GitHub', href: repo('FUSION-NOTES'), icon: 'i-github' }
      ]
    },
    {
      id: 'audiotui',
      name: 'Audio.TUI',
      sub: 'Terminal music player',
      status: 'OPEN SOURCE · PYTHON',
      wip: false,
      accent: '#ffd166',
      icon: 'i-wave',
      tagline: 'A retro terminal music player with a real-time pulse.',
      desc: 'A Textual-powered TUI music player with a smooth spectrum analyzer. Play local files, or route system audio through it to watch anything on your computer move in the terminal.',
      features: [
        'Real-time audio visualizer with system audio capture',
        'File browser, clickable progress bar and volume control',
        'Remembers your track, position and volume between sessions'
      ],
      stack: ['Python', 'Textual', 'System audio', '4 GitHub stars'],
      links: [{ label: 'View on GitHub', href: repo('AUDIO.TUI'), icon: 'i-github', primary: true }]
    },
    {
      id: 'swifttype',
      name: 'Swift_type.',
      sub: 'Typing speed test',
      status: 'PLAY · OPEN SOURCE',
      wip: false,
      accent: '#ffa45b',
      icon: 'i-keyboard',
      tagline: 'Fifteen seconds. One keyboard. Get faster.',
      desc: 'A minimalist typing speed test that adapts to how you type. It tracks WPM and accuracy live, then feeds you more of the words and keys that trip you up with zero network calls.',
      features: [
        '15-second test with live WPM and accuracy',
        'Adaptive difficulty and weak-key targeting',
        'Three keyboard styles, smooth cursor and instant restarts'
      ],
      stack: ['HTML', 'CSS', 'Vanilla JS', '3 GitHub stars'],
      links: [
        { label: 'Play Swift_type.', href: 'https://aditya-giri-4356.github.io/Swift_type./', icon: 'i-external', primary: true },
        { label: 'GitHub', href: repo('Swift_type.'), icon: 'i-github' }
      ]
    },
    {
      id: 'sptterm',
      name: 'SptTerm',
      sub: 'Retro Spotify iOS',
      status: 'EXPERIMENTAL · iOS',
      wip: false,
      accent: '#7cc4ff',
      icon: 'i-terminal',
      tagline: 'Spotify, reimagined as a retro terminal on iOS.',
      desc: 'A CRT-flavoured SwiftUI player interface with ASCII panels, 37 phosphor themes and live ASCII artwork. Runs as a standalone iOS client and an experimental overlay tweak.',
      features: [
        '37 phosphor themes with scanlines and bloom',
        'Real-time ASCII artwork from now-playing data',
        'Four-panel terminal navigation and in-app overlay'
      ],
      stack: ['Swift', 'SwiftUI', 'iOS', '2 GitHub stars'],
      links: [{ label: 'Explore Spt-term on GitHub', href: repo('Spt-term'), icon: 'i-github', primary: true }]
    },
    {
      id: 'nas',
      name: 'NAS Server',
      sub: 'Self-hosted storage',
      status: 'WIP · DEBIAN LINUX',
      wip: true,
      accent: '#c3f26d',
      icon: 'i-server',
      tagline: 'A private cloud running on Debian and my own hardware.',
      desc: 'A Debian-based network-attached storage server built as an ongoing home-lab project: centralized storage and self-hosted services on controlled hardware.',
      features: [
        'Built on Debian Linux',
        'Centralized storage for home-lab workflows',
        'Ongoing hardware & service build'
      ],
      stack: ['Debian Linux', 'Home lab', 'Self-hosted'],
      links: [{ label: 'Ask about it on GitHub', href: GH, icon: 'i-github', primary: true }]
    }
  ];

  const COLS = 27;
  const ROWS = 27;
  const CELL = 3.8;
  const WALL_H = 3.6;

  // Cell constants
  const WALL = 0;
  const HALL = 1;
  const LOBBY = 2;
  const PROJECT_ROOM = 3;
  const DARK_ROOM = 4;

  function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return (s >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function cellToWorld(r, c) {
    return {
      x: (c - (COLS - 1) / 2) * CELL,
      z: (r - (ROWS - 1) / 2) * CELL
    };
  }

  function worldToCell(x, z) {
    return {
      c: Math.round(x / CELL + (COLS - 1) / 2),
      r: Math.round(z / CELL + (ROWS - 1) / 2)
    };
  }

  const LINKEDIN_URL = 'https://www.linkedin.com/in/aditya-giri-794608360/';

  const CERTIFICATIONS = [
    {
      title: 'Mitre Att&ck Framework',
      issuer: 'Cybrary',
      date: 'Issued Apr 2026',
      credentialId: 'CC-93249027-8a46-4b73-babb-2c080bf6bdbb',
      skills: ['Mitre ATT&CK', 'Cybersecurity'],
      url: 'https://app.cybrary.it/courses/api/certificate/CC-93249027-8a46-4b73-babb-2c080bf6bdbb/view'
    },
    {
      title: 'Defensive Security and Cyber Risk',
      issuer: 'Cybrary',
      date: 'Issued Feb 2026',
      credentialId: 'CC-f609fb1f-55fe-4bad-8f64-a004284865cb',
      skills: ['Defensive Security', 'Cyber Risk'],
      url: 'https://app.cybrary.it/courses/api/certificate/CC-f609fb1f-55fe-4bad-8f64-a004284865cb/view'
    },
    {
      title: 'Metasploit Programming',
      issuer: 'MindLuster',
      date: 'Issued Feb 2026',
      credentialId: '720c41c3',
      skills: ['Cybersecurity', 'Metasploit'],
      url: 'https://www.mindluster.com/student/certificate/720c41c3'
    },
    {
      title: 'Fortinet NSE 1 (Cybersecurity Fundamentals)',
      issuer: 'Fortinet',
      date: 'Issued Jan 2026 · Expires Jan 2028',
      credentialId: '9846858217AG',
      skills: ['Cybersecurity'],
      url: 'https://training.fortinet.com/local/cert/my/certificate.php?badge=84'
    },
    {
      title: 'SQL (Basic)',
      issuer: 'HackerRank',
      date: 'Issued Jan 2026',
      credentialId: 'eadd7061c401',
      skills: ['SQL'],
      url: 'https://www.hackerrank.com/certificates/eadd7061c401'
    },
    {
      title: 'Python (Basic)',
      issuer: 'HackerRank',
      date: 'Issued Jan 2026',
      credentialId: 'cd5ea938cc1e',
      skills: ['Python'],
      url: 'https://www.hackerrank.com/certificates/cd5ea938cc1e'
    },
    {
      title: 'Cyber Security and Privacy',
      issuer: 'NPTEL',
      date: 'Issued Jul 2024 · Expires Jan 2036',
      credentialId: 'NPTEL24CS121S1060100479',
      skills: ['Cyber Security', 'Privacy'],
      url: ''
    }
  ];

  // Floor 2 (Level 2 — Personnel & LinkedIn Dossier Wing)
  const FLOOR2_DOSSIERS = [
    {
      id: 'li-about',
      name: 'About Me',
      sub: 'LinkedIn Profile',
      status: 'LEVEL 2 · LINKEDIN',
      wip: false,
      accent: '#6fe7dd',
      icon: 'i-nav',
      tagline: 'Systems developer building TUIs, AI study tools, encrypted chat & security utilities.',
      desc: 'Developer based in India (IST). Focused on turning low-level ideas into fast, tactile software: full-stack web apps, terminal user interfaces, offline encrypted networking, and practical cybersecurity tooling.',
      features: [
        'Full-stack engineering, TUIs & experimental AI tools',
        'Systems & security focus: Rust, cryptography & vulnerability scanning',
        'LinkedIn: linkedin.com/in/aditya-giri-794608360'
      ],
      stack: ['India (IST)', 'Full-Stack', 'Systems', 'Cybersecurity'],
      links: [
        { label: 'Open LinkedIn', href: LINKEDIN_URL, icon: 'i-external', primary: true },
        { label: 'GitHub', href: GH, icon: 'i-github' }
      ]
    },
    {
      id: 'li-certs',
      name: 'Certifications',
      sub: '7 Verified Credentials',
      status: 'LEVEL 2 · LINKEDIN',
      wip: false,
      accent: '#f5a623',
      icon: 'i-lock',
      tagline: 'Cybrary, Fortinet, MindLuster, HackerRank & NPTEL cybersecurity and coding credentials.',
      desc: 'Verified security and programming certifications earned across Mitre ATT&CK, Defensive Security, Metasploit Programming, Fortinet NSE 1, Python, SQL, and NPTEL Cyber Security & Privacy.',
      features: [
        'Mitre Att&ck Framework · Cybrary (Apr 2026) · ID CC-93249027-8a46-4b73-babb-2c080bf6bdbb',
        'Defensive Security and Cyber Risk · Cybrary (Feb 2026) · ID CC-f609fb1f-55fe-4bad-8f64-a004284865cb',
        'Metasploit Programming (MindLuster, Feb 2026) · Fortinet NSE 1 (Jan 2026–Jan 2028) · SQL & Python (HackerRank, Jan 2026) · Cyber Security & Privacy (NPTEL, Jul 2024)'
      ],
      stack: ['Mitre ATT&CK', 'Metasploit', 'Fortinet NSE 1', 'NPTEL', 'HackerRank'],
      links: [{ label: 'View Certifications on LinkedIn', href: `${LINKEDIN_URL}details/certifications/`, icon: 'i-external', primary: true }]
    },
    {
      id: 'li-skills',
      name: 'Core Skills',
      sub: 'Technical Stack',
      status: 'LEVEL 2 · VERIFIED',
      wip: false,
      accent: '#b69cff',
      icon: 'i-book',
      tagline: 'Languages, frameworks & low-level tooling across shipped projects.',
      desc: 'Hands-on experience shipping software across Python, Rust, TypeScript, Swift, and vanilla web technologies—spanning desktop TUIs, mobile iOS interfaces, backend APIs, and WebGL 3D shaders.',
      features: [
        'Languages: Rust, Python, TypeScript, Swift, JavaScript, GLSL',
        'Web & AI: React 19, FastAPI, Supabase, PWAs, Gemini API',
        'Systems: Tokio, UDP, Bluetooth LE, X25519 / XChaCha20-Poly1305'
      ],
      stack: ['Rust', 'Python', 'TypeScript', 'Swift', 'Three.js'],
      links: [{ label: 'GitHub Repositories', href: GH, icon: 'i-github', primary: true }]
    },
    {
      id: 'li-security',
      name: 'Security & Tools',
      sub: 'Cybersecurity & Systems',
      status: 'LEVEL 2 · PORTFOLIO',
      wip: false,
      accent: '#ff8fa3',
      icon: 'i-lock',
      tagline: 'Application security auditing, Hopchat P2P cryptography & self-hosted Debian NAS.',
      desc: 'Building practical defensive security and privacy-first tools: threat-modeled web apps, an offline encrypted terminal messenger in Rust (Hopchat), and a hardened self-hosted Debian NAS server.',
      features: [
        'Application security & attack-surface threat modeling',
        'Hopchat — Offline encrypted P2P chat (X25519 + Ed25519)',
        'Debian NAS — Self-hosted home-lab storage infrastructure'
      ],
      stack: ['Security', 'Rust', 'Linux', 'Networking'],
      links: [
        { label: 'Hopchat on GitHub', href: repo('hopchat'), icon: 'i-github', primary: true },
        { label: 'LinkedIn', href: LINKEDIN_URL, icon: 'i-external' }
      ]
    },
    {
      id: 'li-experience',
      name: 'Experience',
      sub: 'Education & Roles',
      status: 'EDITABLE · LINKEDIN',
      wip: true,
      accent: '#7cc4ff',
      icon: 'i-terminal',
      tagline: 'Academic path, engineering roles & independent builds.',
      desc: 'Full education history and experience timelines are hosted on LinkedIn (behind login). Paste your exact roles, school/degree, and dates into FLOOR2_DOSSIERS in dungeon.js to display them on this wall board.',
      features: [
        'Independent Developer — Open-source TUIs, web apps & security tools',
        'Add Education — Degree · Institution · Year (in dungeon.js)',
        'Add Role / Internship — Company · Dates (in dungeon.js)'
      ],
      stack: ['Experience', 'Education', 'Builder'],
      links: [{ label: 'Open LinkedIn Profile', href: LINKEDIN_URL, icon: 'i-external', primary: true }]
    },
    {
      id: 'li-highlights',
      name: 'Shipped Builds',
      sub: 'GitHub Highlights',
      status: 'LEVEL 2 · OPEN SOURCE',
      wip: false,
      accent: '#ffd166',
      icon: 'i-wave',
      tagline: 'Seven+ open-source releases across terminal, web, AI & iOS.',
      desc: 'Public releases built to solve real problems—from live GPS navigation in the terminal (TermGPS) to AI study guide synthesis (FUSION-NOTES), real-time audio visualization (Audio.TUI), and retro iOS CRT players (SptTerm).',
      features: [
        'TermGPS — Cross-platform turn-by-turn terminal GPS (18★)',
        'FUSION-NOTES — Live collaborative AI study PWA',
        'Audio.TUI, Swift_type., SptTerm & Photography Portfolio'
      ],
      stack: ['Open Source', 'PWA', 'TUI', 'iOS'],
      links: [
        { label: 'Explore GitHub', href: GH, icon: 'i-github', primary: true },
        { label: 'FUSION-NOTES', href: 'https://fusion-notes.netlify.app/', icon: 'i-external' }
      ]
    },
    {
      id: 'li-contact',
      name: 'Connect',
      sub: 'LinkedIn & Socials',
      status: 'LEVEL 2 · CONTACT',
      wip: false,
      accent: '#ffa45b',
      icon: 'i-external',
      tagline: 'Open to collaborations, internships & engineering builds.',
      desc: 'Direct links to LinkedIn, GitHub, Instagram, and Photography Portfolio. Open to systems engineering, security, full-stack, and AI tool collaborations.',
      features: [
        'LinkedIn: linkedin.com/in/aditya-giri-794608360',
        'GitHub: github.com/Aditya-Giri-4356',
        'Instagram: @adityagiri.4356 · Photography Portfolio'
      ],
      stack: ['LinkedIn', 'GitHub', 'Instagram', 'Photography'],
      links: [
        { label: 'Connect on LinkedIn', href: LINKEDIN_URL, icon: 'i-external', primary: true },
        { label: 'GitHub', href: GH, icon: 'i-github' }
      ]
    }
  ];

  function generateBuilding(seedInput, floor = 1) {
    const floorNum = floor === 2 ? 2 : 1;
    const baseSeed = seedInput || ((Math.floor(Math.random() * 0xffff) + 0x1000) & 0xffff);
    const seed = floorNum === 2 ? ((baseSeed + 0x2027) & 0xffff) : baseSeed;
    const rng = makeRng(seed);
    const grid = Array.from({ length: ROWS }, () => new Uint8Array(COLS));
    const roomSource = floorNum === 2 ? FLOOR2_DOSSIERS : PROJECTS;

    // Candidate 3x3 room centers on spaced lattice (every 5 cells gives 5x5 = 25 slots,
    // guaranteed room separation >= 2 cells for crisp walls and hallways)
    const slots = [];
    for (let r = 3; r <= ROWS - 4; r += 5) {
      for (let c = 3; c <= COLS - 4; c += 5) {
        // Subtle 1-cell jitter inside safe bounds so layouts vary organically
        const jr = r + (r > 3 && r < ROWS - 4 ? Math.floor(rng() * 3) - 1 : 0);
        const jc = c + (c > 3 && c < COLS - 4 ? Math.floor(rng() * 3) - 1 : 0);
        slots.push({ r: jr, c: jc });
      }
    }

    // Pick Spawn Lobby near bottom-center or a corner edge so player progresses inward
    slots.sort((a, b) => Math.hypot(a.r - (ROWS - 5), a.c - (COLS >> 1)) - Math.hypot(b.r - (ROWS - 5), b.c - (COLS >> 1)));
    const lobbyAnchor = slots.shift();
    shuffle(slots, rng);

    // Assign 7 Project / Dossier Rooms + 4 Pitch-Dark Ambush Rooms
    const shuffledProjects = shuffle([...roomSource], rng);
    const rooms = [];

    const lobbyRoom = {
      id: 'lobby',
      type: LOBBY,
      lit: true,
      cr: lobbyAnchor.r,
      cc: lobbyAnchor.c,
      r0: lobbyAnchor.r - 1,
      r1: lobbyAnchor.r + 1,
      c0: lobbyAnchor.c - 1,
      c1: lobbyAnchor.c + 1,
      doors: []
    };
    rooms.push(lobbyRoom);

    for (let i = 0; i < shuffledProjects.length; i++) {
      const anchor = slots[i];
      rooms.push({
        id: shuffledProjects[i].id,
        project: shuffledProjects[i],
        type: PROJECT_ROOM,
        lit: false, // ABSOLUTELY NO ROOM LIGHTS
        cr: anchor.r,
        cc: anchor.c,
        r0: anchor.r - 1,
        r1: anchor.r + 1,
        c0: anchor.c - 1,
        c1: anchor.c + 1,
        doors: [],
        cleared: false
      });
    }

    for (let i = 0; i < 4; i++) {
      const anchor = slots[shuffledProjects.length + i];
      rooms.push({
        id: `dark-${i}`,
        type: DARK_ROOM,
        lit: false, // ABSOLUTELY NO ROOM LIGHTS
        cr: anchor.r,
        cc: anchor.c,
        r0: anchor.r - 1,
        r1: anchor.r + 1,
        c0: anchor.c - 1,
        c1: anchor.c + 1,
        doors: []
      });
    }

    // Carve room interiors first
    for (const rm of rooms) {
      for (let r = rm.r0; r <= rm.r1; r++) {
        for (let c = rm.c0; c <= rm.c1; c++) {
          grid[r][c] = rm.type;
        }
      }
    }

    // Carve connecting hallways via Prim's MST + extra tactical loops
    const connected = [rooms[0]];
    const remaining = rooms.slice(1);

    function carveCorridor(rA, cA, rB, cB) {
      let r = rA;
      let c = cA;
      const horizFirst = rng() < 0.5;
      const stepR = () => {
        while (r !== rB) {
          r += r < rB ? 1 : -1;
          if (grid[r][c] === WALL) grid[r][c] = HALL;
        }
      };
      const stepC = () => {
        while (c !== cB) {
          c += c < cB ? 1 : -1;
          if (grid[r][c] === WALL) grid[r][c] = HALL;
        }
      };
      if (horizFirst) {
        stepC();
        stepR();
      } else {
        stepR();
        stepC();
      }
    }

    while (remaining.length > 0) {
      let bestDist = Infinity;
      let bestRemIdx = 0;
      let bestConn = connected[0];
      for (let i = 0; i < remaining.length; i++) {
        for (const cn of connected) {
          const d = Math.abs(remaining[i].cr - cn.cr) + Math.abs(remaining[i].cc - cn.cc);
          if (d < bestDist) {
            bestDist = d;
            bestRemIdx = i;
            bestConn = cn;
          }
        }
      }
      const next = remaining.splice(bestRemIdx, 1)[0];
      carveCorridor(bestConn.cr, bestConn.cc, next.cr, next.cc);
      connected.push(next);
    }

    // Add 5 loop hallways between nearby non-adjacent rooms so guards can flank & search
    for (let k = 0; k < 5; k++) {
      const a = rooms[Math.floor(rng() * rooms.length)];
      const b = rooms[Math.floor(rng() * rooms.length)];
      if (a !== b) carveCorridor(a.cr, a.cc, b.cr, b.cc);
    }

    // Find doorways for each room (hallway cells touching the 3x3 perimeter)
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1]
    ];
    for (const rm of rooms) {
      const seen = new Set();
      for (let r = rm.r0; r <= rm.r1; r++) {
        for (let c = rm.c0; c <= rm.c1; c++) {
          for (const [dr, dc] of dirs) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr < 1 || nr >= ROWS - 1 || nc < 1 || nc >= COLS - 1) continue;
            if (grid[nr][nc] === HALL) {
              const key = `${nr},${nc}`;
              if (!seen.has(key)) {
                seen.add(key);
                rm.doors.push({ r: nr, c: nc, inR: r, inC: c });
              }
            }
          }
        }
      }
    }

    // Build interior cover props (pillars / crates / server racks) without blocking doorways or centers
    const props = []; // { x, z, w, d, h, kind }
    const propCells = new Set();

    for (const rm of rooms) {
      if (rm.type === LOBBY) continue;
      // Place 1 or 2 tactical cover objects in non-door corners of each room
      const corners = [
        [rm.r0, rm.c0],
        [rm.r0, rm.c1],
        [rm.r1, rm.c0],
        [rm.r1, rm.c1]
      ];
      shuffle(corners, rng);
      let placed = 0;
      for (const [pr, pc] of corners) {
        if (placed >= 2) break;
        const blocksDoor = rm.doors.some((d) => Math.abs(d.inR - pr) + Math.abs(d.inC - pc) === 0);
        if (blocksDoor) continue;
        const pos = cellToWorld(pr, pc);
        const kind = rm.type === PROJECT_ROOM ? (placed === 0 ? 'rack' : 'crate') : (rng() < 0.5 ? 'pillar' : 'crate');
        const size = kind === 'pillar' ? 1.15 : 1.35;
        props.push({
          x: pos.x + (rng() - 0.5) * 0.45,
          z: pos.z + (rng() - 0.5) * 0.45,
          w: size,
          d: size,
          h: kind === 'crate' ? 1.35 : WALL_H,
          kind,
          roomId: rm.id
        });
        propCells.add(`${pr},${pc}`);
        placed++;
      }
    }

    // Build project terminals at center of each Project Room
    const terminals = [];
    for (const rm of rooms) {
      if (rm.type !== PROJECT_ROOM) continue;
      const center = cellToWorld(rm.cr, rm.cc);
      // Face primary doorway
      let yaw = 0;
      if (rm.doors.length > 0) {
        const dPos = cellToWorld(rm.doors[0].r, rm.doors[0].c);
        yaw = Math.atan2(dPos.x - center.x, dPos.z - center.z);
      }
      terminals.push({
        id: rm.project.id,
        project: rm.project,
        room: rm,
        x: center.x,
        z: center.z,
        yaw,
        unlocked: false
      });
    }

    // Physical interactive doors on Floor 2: 1 primary blast door per Dossier Room & Dark Room (cuts draw calls in half!)
    const doorways = [];
    const seenDoorKey = new Set();
    for (const rm of rooms) {
      if (rm.type === LOBBY || rm.doors.length === 0) continue;
      const d = rm.doors[0];
      const key = `${d.r},${d.c}`;
      if (seenDoorKey.has(key)) continue;
      seenDoorKey.add(key);
      const hPos = cellToWorld(d.r, d.c);
      const iPos = cellToWorld(d.inR, d.inC);
      const axis = d.r !== d.inR ? 'x' : 'z';
      doorways.push({
        id: `door-${rm.id}-${d.r}-${d.c}`,
        roomId: rm.id,
        r: d.r,
        c: d.c,
        x: (hPos.x + iPos.x) * 0.5,
        z: (hPos.z + iPos.z) * 0.5,
        axis,
        open: false
      });
    }

    // Elevator cab placement inside Spawn Lobby (walkable open pad facing inward, linking Floor 1 <-> Floor 2)
    const elLobbyCenter = cellToWorld(lobbyRoom.cr, lobbyRoom.cc);
    const elevator = {
      x: elLobbyCenter.x + 4.35,
      z: elLobbyCenter.z - 0.6,
      yaw: -Math.PI * 0.5,
      targetFloor: floorNum === 1 ? 2 : 1,
      label: floorNum === 1 ? 'FLOOR 2 ▲ · LINKEDIN & DOSSIERS' : 'FLOOR 1 ▼ · PROJECTS'
    };

    // Build enemy spawn list:
    // Floor 1: 1 ambush guard per Project Room + 1 per Dark Room + 3 corridor roamers (~14 total)
    // Floor 2: More hostiles without crushing 60 FPS — 1 ambush per room + 2 extra room guards + 1 per Dark Room + 5 roamers (~18 total)
    const enemySpawns = [];
    let extraRoomsLeft = floorNum === 2 ? 1 : 0;
    for (const rm of rooms) {
      if (rm.type === PROJECT_ROOM) {
        const spots = [
          [rm.r0, rm.c0],
          [rm.r0, rm.c1],
          [rm.r1, rm.c0],
          [rm.r1, rm.c1]
        ].filter(([sr, sc]) => !propCells.has(`${sr},${sc}`) && !rm.doors.some((d) => d.inR === sr && d.inC === sc));
        shuffle(spots, rng);
        const countHere = extraRoomsLeft > 0 ? 2 : 1;
        if (extraRoomsLeft > 0) extraRoomsLeft--;
        for (let k = 0; k < countHere; k++) {
          const chosen = spots.length ? spots[k % spots.length] : [rm.cr, rm.cc];
          const wPos = cellToWorld(chosen[0], chosen[1]);
          enemySpawns.push({
            x: wPos.x + (k > 0 ? 0.55 : 0) + (chosen[1] === rm.cc ? 0.8 : 0),
            z: wPos.z + (k > 0 ? -0.55 : 0) + (chosen[0] === rm.cr ? 0.8 : 0),
            r: chosen[0],
            c: chosen[1],
            mode: k === 0 ? 'ambush' : 'patrol',
            roomId: rm.id
          });
        }
      } else if (rm.type === DARK_ROOM) {
        const wPos = cellToWorld(rm.cr, rm.cc);
        enemySpawns.push({
          x: wPos.x,
          z: wPos.z,
          r: rm.cr,
          c: rm.cc,
          mode: 'patrol',
          roomId: rm.id
        });
      }
    }

    // Extra corridor roamers at hallway cells far from the spawn lobby
    const hallCells = [];
    for (let r = 1; r < ROWS - 1; r++) {
      for (let c = 1; c < COLS - 1; c++) {
        if (grid[r][c] === HALL) {
          const distLobby = Math.abs(r - lobbyRoom.cr) + Math.abs(c - lobbyRoom.cc);
          if (distLobby >= (floorNum === 2 ? 8 : 11)) hallCells.push({ r, c });
        }
      }
    }
    shuffle(hallCells, rng);
    const roamerCount = floorNum === 2 ? 4 : 3;
    for (let i = 0; i < Math.min(roamerCount, hallCells.length); i++) {
      const hc = hallCells[i];
      const wPos = cellToWorld(hc.r, hc.c);
      enemySpawns.push({
        x: wPos.x,
        z: wPos.z,
        r: hc.r,
        c: hc.c,
        mode: 'patrol',
        roomId: null
      });
    }

    // Precompute BFS distance fields for each Project Room (used by the dynamic Waypoint Arrow!)
    const distCache = new Map();
    function getDistField(targetR, targetC) {
      const key = `${targetR},${targetC}`;
      if (distCache.has(key)) return distCache.get(key);
      const dist = new Int16Array(ROWS * COLS).fill(-1);
      const queue = new Int16Array(ROWS * COLS * 2);
      let head = 0;
      let tail = 0;
      dist[targetR * COLS + targetC] = 0;
      queue[tail++] = targetR;
      queue[tail++] = targetC;
      while (head < tail) {
        const cr = queue[head++];
        const cc = queue[head++];
        const cd = dist[cr * COLS + cc];
        for (const [dr, dc] of dirs) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
          if (grid[nr][nc] === WALL) continue;
          const idx = nr * COLS + nc;
          if (dist[idx] === -1) {
            dist[idx] = cd + 1;
            queue[tail++] = nr;
            queue[tail++] = nc;
          }
        }
      }
      distCache.set(key, dist);
      return dist;
    }

    // Returns world point of the next corridor cell toward (targetR, targetC) + step count
    function getNextWaypoint(fromX, fromZ, targetR, targetC) {
      const cur = worldToCell(fromX, fromZ);
      const cr = Math.max(0, Math.min(ROWS - 1, cur.r));
      const cc = Math.max(0, Math.min(COLS - 1, cur.c));
      const field = getDistField(targetR, targetC);
      const curD = field[cr * COLS + cc];
      if (curD <= 1) {
        return { wp: cellToWorld(targetR, targetC), steps: Math.max(0, curD) };
      }

      // Trace 2 steps ahead along shortest path so arrow smoothly leads into turns
      let sr = cr;
      let sc = cc;
      for (let step = 0; step < 2; step++) {
        let bestR = sr;
        let bestC = sc;
        let bestD = field[sr * COLS + sc];
        for (const [dr, dc] of dirs) {
          const nr = sr + dr;
          const nc = sc + dc;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
          const nd = field[nr * COLS + nc];
          if (nd >= 0 && (bestD < 0 || nd < bestD)) {
            bestD = nd;
            bestR = nr;
            bestC = nc;
          }
        }
        sr = bestR;
        sc = bestC;
      }
      return { wp: cellToWorld(sr, sc), steps: curD };
    }

    // Corridor wall arrow plaques pointing along the floorplan toward nearby Project Rooms
    const corridorArrows = [];
    const projRooms = rooms.filter((r) => r.type === PROJECT_ROOM);
    for (let r = 2; r < ROWS - 2; r += 2) {
      for (let c = 2; c < COLS - 2; c += 2) {
        if (grid[r][c] !== HALL) continue;
        // Pick closest project room by BFS distance
        let bestProj = null;
        let bestSteps = Infinity;
        for (const pr of projRooms) {
          const d = getDistField(pr.cr, pr.cc)[r * COLS + c];
          if (d >= 0 && d < bestSteps) {
            bestSteps = d;
            bestProj = pr;
          }
        }
        if (!bestProj || bestSteps > 14) continue;
        const pos = cellToWorld(r, c);
        const guide = getNextWaypoint(pos.x, pos.z, bestProj.cr, bestProj.cc);
        // Find an adjacent wall on which to mount the glowing arrow sign
        for (const [dr, dc] of dirs) {
          if (grid[r + dr][c + dc] === WALL) {
            const dx = guide.wp.x - pos.x;
            const dz = guide.wp.z - pos.z;
            if (Math.hypot(dx, dz) < 0.2) continue;
            corridorArrows.push({
              x: pos.x + dc * (CELL * 0.48),
              z: pos.z + dr * (CELL * 0.48),
              wallNormalX: -dc,
              wallNormalZ: -dr,
              targetX: guide.wp.x,
              targetZ: guide.wp.z,
              accent: bestProj.project.accent,
              projectName: bestProj.project.name
            });
            break;
          }
        }
      }
    }

    // Collect walkable cells for enemy patrol targets
    const patrolPoints = [];
    for (const rm of rooms) {
      patrolPoints.push({ r: rm.cr, c: rm.cc, ...cellToWorld(rm.cr, rm.cc) });
    }

    // Sparse emergency corridor lights (~half of corridor junctions unlit so weapon flashlight matters; rooms stay pitch black!)
    const corridorLights = [];
    const lobbyCenter = cellToWorld(lobbyRoom.cr, lobbyRoom.cc);
    corridorLights.push({ x: lobbyCenter.x, z: lobbyCenter.z, color: 0xffdfad, intensity: 2.65, distance: 12.8 });
    for (let r = 2; r < ROWS - 2; r += 3) {
      for (let c = 2; c < COLS - 2; c += 3) {
        if (grid[r][c] === HALL && rng() < 0.52) {
          const lp = cellToWorld(r, c);
          corridorLights.push({ x: lp.x, z: lp.z, color: 0xd4f1ff, intensity: 1.75, distance: 10.2 });
        }
      }
    }

    return {
      seed,
      baseSeed,
      floor: floorNum,
      floorLabel: floorNum === 2 ? 'FL 2 · DOSSIER WING' : 'FL 1 · PROJECTS',
      seedLabel: `FL${floorNum} #${seed.toString(16).toUpperCase().padStart(4, '0')}`,
      COLS,
      ROWS,
      CELL,
      WALL_H,
      WALL,
      HALL,
      LOBBY,
      PROJECT_ROOM,
      DARK_ROOM,
      grid,
      rooms,
      lobbyRoom,
      terminals,
      props,
      doorways: floorNum === 2 ? doorways : [],
      elevator,
      enemySpawns,
      patrolPoints,
      corridorArrows,
      corridorLights,
      cellToWorld,
      worldToCell,
      getDistField,
      getNextWaypoint
    };
  }

  window.Dungeon = {
    PROJECTS,
    CERTIFICATIONS,
    FLOOR2_DOSSIERS,
    generateBuilding,
    CELL,
    WALL_H,
    COLS,
    ROWS
  };
})();
