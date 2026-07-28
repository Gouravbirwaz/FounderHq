# 🚀 FounderHQ - The Startup Command Center

FounderHQ is a unified, production-ready **Command Center** designed to bridge the gap between founders, investors, and mentors. By consolidating communication pipelines, real-time pitching facilities, secure document sharing, and equity modeling tools, it serves as the operational backbone for early-stage startup execution.

---

## 🔥 What Makes FounderHQ Cool?

*   **⚡ Real-Time Collaborative "Huddles"**: Built on WebRTC signaling and Socket.io, users can initiate instant audio/video sessions directly from their dashboards or mobile devices for pitch evaluations and mentoring.
*   **📊 Live Pitch Rooms & Presence**: A dedicated WebSocket microservice tracks active investor presence, counts, and live status updates, allowing founders to see real-time engagement as it happens.
*   **🔒 Secure Document Vault**: A granular, permission-controlled locker to store pitch decks, legal contracts, and term sheets with metadata extraction and secure sharing mechanics.
*   **🧮 Smart Cap Table & Funding Engine**: Automated calculations for dilution, investment rounds, pre/post-money valuations, and equity distribution math.
*   **📱 Google Pay & Groww-Inspired Mobile Companion**: A beautiful Flutter app featuring Riverpod state management, biometric-friendly vault access, and interactive charts built with `fl_chart`.
*   **🐳 Production-Ready GitOps & Kubernetes**: Comes pre-packaged with ArgoCD definitions, Horizontal Pod Autoscaling (HPA), ingress resources, and persistent volume orchestrations to deploy on any K8s cluster.

---

## 📐 Architecture Overview

```mermaid
graph TD
    subgraph Client Tier
        Web[Next.js Web Client]
        Mobile[Flutter Mobile App]
    end

    subgraph Service Layer
        FastAPI[FastAPI Core Backend]
        Huddle[Huddle WebRTC Server]
        FundraiseWS[Fundraise WebSocket Server]
    end

    subgraph Database & DevOps
        Mongo[(MongoDB)]
        Argo[ArgoCD GitOps]
        K8s[Kubernetes Cluster]
    end

    Web & Mobile -->|HTTP REST & Auth| FastAPI
    Web & Mobile -->|WebRTC Signals| Huddle
    Web & Mobile -->|Live Event Sockets| FundraiseWS
    
    FastAPI -->|Internal Events / Emit| FundraiseWS
    
    FastAPI & Huddle & FundraiseWS -->|Data Persistence| Mongo
    Argo -->|Declarative Sync| K8s
    K8s -->|Orchestrates| ServiceLayer[FastAPI / Huddle / FundraiseWS / Web]
```

---

## 🏗 Repository Structure

```bash
.
├── frontend-nextjs/       # Next.js 16 (App Router) Web application
├── backend-python/        # FastAPI Main Backend (Python)
├── huddle-feature/        # WebRTC Signal Server (Node.js/Express)
├── fundraise-ws/          # Pitch Room WebSocket Service (Node.js)
├── founderhq_app/         # Cross-platform Mobile Companion (Flutter)
├── k8s/                   # Kubernetes Manifests (Deployments, HPA, Ingress)
├── argocd/                # GitOps Application Sync Config
├── docker-compose.yml     # Local orchestration for all services
└── README.md              # Project documentation
```

---

## 🛠 Quick Start & Installation

### Method 1: Docker Compose (All-in-One Local Setup)

To launch the web client, core backend, database, and socket microservices in unison:

```bash
# 1. Clone the project
git clone https://github.com/Gouravbirwaz/FounderHq.git
cd FounderHq

# 2. Spin up containers
docker-compose up --build
```

Access points:
*   **Frontend Web**: `http://localhost:3000`
*   **FastAPI backend**: `http://localhost:8000`
*   **Huddle Service**: `http://localhost:5001`
*   **Fundraising WS**: `http://localhost:5002`

---

### Method 2: Individual Service Setup

#### 1. Core Backend (FastAPI)
```bash
cd backend-python
python -m venv env
source env/bin/activate  # On Windows: .\env\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload
```

#### 2. Web Frontend (Next.js)
```bash
cd frontend-nextjs
npm install
npm run dev
```

#### 3. Huddle Microservice (Node.js)
```bash
cd huddle-feature/server
npm install
node index.js
```

#### 4. Fundraising WS (Node.js)
```bash
cd fundraise-ws/server
npm install
node index.js
```

#### 5. Mobile Client (Flutter)
Ensure you have the Flutter SDK configured. Run with target backend override:
```bash
cd founderhq_app
flutter pub get
flutter run --dart-define=API_URL=http://localhost:8000
```

---

## ⚙️ Environment Configuration

### FastAPI Backend (`backend-python/.env`)
*   `MONGO_URL`: MongoDB URI
*   `DB_NAME`: `founderhq`
*   `JWT_SECRET`: Secret key for token verification

### Next.js Client (`frontend-nextjs/.env.local`)
*   `NEXT_PUBLIC_API_URL`: `http://localhost:8000`
*   `NEXT_PUBLIC_WS_URL`: `ws://localhost:8000`

### Huddle Microservice (`huddle-feature/server/.env`)
*   `MONGO_URI`: `mongodb://localhost:27017/huddle_db`
*   `JWT_SECRET`: Secret key for session security

### Fundraising WS (`fundraise-ws/server/.env`)
*   `MONGO_URI`: `mongodb://localhost:27017/founderhq`
*   `PORT`: `5002`

---

## 🛡 License

This project is licensed under the ISC License.

