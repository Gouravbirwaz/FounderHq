import matplotlib.pyplot as plt
import matplotlib.patches as patches
from matplotlib.patches import FancyBboxPatch, Polygon

# Create high-resolution dark mode canvas (wider 18:24 proportion)
fig = plt.figure(figsize=(18, 24), facecolor='#0B0F17', dpi=300)
ax = fig.add_subplot(111)
ax.set_facecolor('#0B0F17')
ax.set_xlim(0, 100)
ax.set_ylim(0, 100)
ax.axis('off')

# Color palette
C_BG = '#131822'
C_BORDER = '#263040'
C_BORDER_HI = '#58A6FF'
C_TEXT_TITLE = '#F0F6FC'
C_TEXT_SUB = '#8B949E'
C_ACCENT_BLUE = '#58A6FF'
C_ACCENT_GREEN = '#3FB950'
C_ACCENT_PURPLE = '#BC8CFF'
C_ACCENT_YELLOW = '#D29922'
C_ACCENT_RED = '#F85149'
C_ACCENT_CYAN = '#39D2C0'
C_LINE = '#313D4F'

def draw_container(x, y, w, h, title, label_color=C_TEXT_SUB):
    rect = FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.2,rounding_size=0.8",
                          edgecolor=C_BORDER, facecolor='#0E131C', linewidth=1.2, zorder=1)
    ax.add_patch(rect)
    ax.text(x + 2, y + h - 1.6, title.upper(), color=label_color, fontsize=8.5,
            fontweight='bold', family='sans-serif', zorder=2)

def draw_node(x, y, w, h, title, subtitle="", badge="", port="", border_color=C_BORDER, face_color=C_BG):
    rect = FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.2,rounding_size=0.6",
                          edgecolor=border_color, facecolor=face_color, linewidth=1.2, zorder=3)
    ax.add_patch(rect)
    
    # Calculate spacing cleanly
    if subtitle and badge:
        ax.text(x + w/2, y + h*0.74, title, color=C_TEXT_TITLE, fontsize=9.2,
                fontweight='bold', ha='center', va='center', zorder=4)
        ax.text(x + w/2, y + h*0.44, subtitle, color=C_TEXT_SUB, fontsize=7.2,
                ha='center', va='center', zorder=4)
        ax.text(x + w/2, y + h*0.18, badge, color=C_ACCENT_CYAN, fontsize=6.8,
                fontweight='bold', ha='center', va='center', zorder=4, family='monospace')
    elif subtitle:
        ax.text(x + w/2, y + h*0.62, title, color=C_TEXT_TITLE, fontsize=9.2,
                fontweight='bold', ha='center', va='center', zorder=4)
        ax.text(x + w/2, y + h*0.32, subtitle, color=C_TEXT_SUB, fontsize=7.2,
                ha='center', va='center', zorder=4)
    else:
        ax.text(x + w/2, y + h*0.5, title, color=C_TEXT_TITLE, fontsize=9.2,
                fontweight='bold', ha='center', va='center', zorder=4)
        
    if port:
        ax.text(x + w - 1.2, y + 0.9, port, color=C_ACCENT_BLUE, fontsize=6.8,
                ha='right', va='bottom', zorder=4, family='monospace')

def draw_arrow(x1, y1, x2, y2, label="", label_pos=0.5, color=C_ACCENT_BLUE, rad=0.0, linestyle='-'):
    arrow = patches.FancyArrowPatch((x1, y1), (x2, y2),
                                    connectionstyle=f"arc3,rad={rad}",
                                    arrowstyle='-|>',
                                    mutation_scale=9,
                                    color=color,
                                    linewidth=1.1,
                                    linestyle=linestyle,
                                    zorder=5)
    ax.add_patch(arrow)
    if label:
        lx = x1 + (x2 - x1) * label_pos
        ly = y1 + (y2 - y1) * label_pos
        ax.text(lx, ly, f" {label} ", color=C_TEXT_SUB, fontsize=6.5,
                ha='center', va='center', zorder=6,
                bbox=dict(boxstyle="square,pad=0.12", fc='#0B0F17', ec=C_BORDER, lw=0.5))

# ── HEADER ──
ax.text(50, 98.2, "STARTUP COMMAND CENTER — PRODUCTION SYSTEM DESIGN",
        color=C_TEXT_TITLE, fontsize=13.5, fontweight='bold', ha='center', va='center')
ax.text(50, 96.8, "DISTRIBUTED MICROSERVICES, EVENT-DRIVEN MESSAGING & GITOPS DEPLOYMENT ARCHITECTURE",
        color=C_ACCENT_BLUE, fontsize=7.8, ha='center', va='center')

# ── TIER 1: CLIENT TIER (y: 88 to 95.5) ──
draw_container(5, 88.0, 90, 7.5, "Client Tier (Web, Admin & Cross-Platform Mobile)", C_ACCENT_BLUE)
draw_node(9, 88.8, 24, 5.0, "Next.js Admin Panel", "SSR · System Observability · User Audits", ":3001")
draw_node(38, 88.8, 24, 5.0, "Next.js Web Client", "App Router · ISR · Deal Vault & Escrows", ":3000", border_color=C_BORDER_HI)
draw_node(67, 88.8, 24, 5.0, "Flutter Mobile App", "Riverpod State · Biometric Vault · fl_chart", "Mobile/iOS")

# Connectors: Clients -> CDN & Ingress
draw_arrow(21, 88.8, 21, 85.0, "Ingress Route", color=C_LINE)
draw_arrow(50, 88.8, 50, 85.0, "Ingress Route", color=C_LINE)
draw_arrow(79, 88.8, 79, 85.0, "Ingress Route", color=C_LINE)

# ── TIER 2: EDGE & CDN LAYER (y: 78.5 to 85.0) ──
draw_container(5, 78.5, 90, 6.5, "Edge, CDN & Pre-Signed URL Offload Layer", C_ACCENT_CYAN)
draw_node(9, 79.4, 40, 4.3, "CloudFront CDN / Edge Caching", "Static Assets · Brotli · Geo-Distributed Edge (24h TTL)", "Cache-Control: public, max-age=86400")
draw_node(51, 79.4, 40, 4.3, "S3 Pre-Signed URL Engine", "15-Min Signed PUT/GET Tokens · Direct Browser Upload", "Bypasses Backend RAM Bottleneck", border_color=C_ACCENT_YELLOW)

# ── TIER 3: API GATEWAY & CORE BACKEND (y: 64 to 76.5) ──
draw_container(12, 64.0, 76, 12.5, "API Gateway & Routing Tier (Kubernetes Ingress)", C_ACCENT_YELLOW)
draw_node(15, 69.8, 70, 4.8, "Kubernetes NGINX Ingress Controller (L7 Load Balancer)",
          "Path-Based Routing · Sticky Sessions · TLS Termination · WebSocket Upgrade Protocol",
          "HPA: 2 → 6 Pods (60% CPU) | Rate Limit: 100 req/min (Login 5/min)", border_color=C_BORDER_HI)

draw_node(22, 65.0, 56, 3.8, "FastAPI Core Application Backend",
          "13 REST Routers: Auth, Cap-Table, Escrow, Funding, Billing, Deals & Vault",
          ":8000 / :8001", border_color=C_ACCENT_GREEN)

# Connectors
draw_arrow(50, 69.8, 50, 68.8, "REST API & Auth", color=C_ACCENT_BLUE)
draw_arrow(25, 69.8, 25, 61.5, "WebRTC Signals", rad=-0.12, color=C_LINE)
draw_arrow(75, 69.8, 75, 61.5, "Live Sockets", rad=0.12, color=C_LINE)

# ── TIER 4: MICROSERVICES TIER (y: 47 to 61.5) ──
draw_container(5, 47.0, 90, 14.5, "Microservices Tier (Polyglot Decoupled Services)", C_ACCENT_PURPLE)

draw_node(7, 48.0, 16.5, 11.2, "Node.js Notification\nService",
          "RabbitMQ Consumer\nEmail SMTP Engine\nFCM Push Alerts\nIn-App Notifications",
          "DLQ Backoff (10-60s)", ":8002", border_color=C_ACCENT_YELLOW)

draw_node(25, 48.0, 16.5, 11.2, "Python Recommendation\nService",
          "PyTorch NLP\nSentenceTransformers\nall-MiniLM-L6-v2\n384d Zero-Pad 1536d",
          "pgvector HNSW Cosine", ":8003", border_color=C_ACCENT_BLUE)

draw_node(43, 48.0, 15.5, 11.2, "Python Agentic\nAI Service",
          "Gemini 2.5 Flash\n5-Step Tool Calling\nInvestor Pitch Griller\nDue Diligence Scanner",
          "3-Model Fallback Chain", ":8004", border_color=C_ACCENT_RED)

draw_node(60, 48.0, 16.5, 11.2, "Node.js WebRTC\nSignaling Server",
          "P2P Video/Audio\nSTUN/TURN Signaling\nOffer/Answer Relay\nRoom Session Timers",
          "Mesh WebRTC Sockets", ":5001", border_color=C_ACCENT_GREEN)

draw_node(78, 48.0, 15.5, 11.2, "Node.js Fundraise\nPresence WS",
          "Live Pitch Rooms\nPresence Counter\nViewer Heartbeats\nInternal /emit Bridge",
          "Socket.io Scaler", ":5002", border_color=C_BORDER_HI)

# Core Service publishes event to queues
draw_arrow(50, 65.0, 50, 48.0, "Publishes Domain Events", rad=0.0, color=C_ACCENT_YELLOW)

# ── TIER 5: MESSAGE BROKER, CACHING & PERSISTENCE (y: 19 to 44) ──
# Left Container: Messaging & Cache
draw_container(5, 19.0, 43, 25.0, "Message Broker & Caching Layer", C_ACCENT_RED)

draw_node(8, 33.5, 37, 8.5, "Redis 7 In-Memory Store & Pub/Sub",
          "L1/L2 Recommendation Cache (SHA-256 Key Hash)\nSocket.io Horizontal Adapter (Multi-Pod Sync)\nSession TTL & Live Investor Count Buffers",
          "TTL: 3600s | Eviction: allkeys-lru", ":6379", border_color=C_ACCENT_RED)

# RabbitMQ Diamond
diamond_pts = [(26.5, 30.5), (35.5, 25.5), (26.5, 20.5), (17.5, 25.5)]
diamond_patch = Polygon(diamond_pts, closed=True, edgecolor=C_ACCENT_YELLOW, facecolor='#131822', linewidth=1.5, zorder=3)
ax.add_patch(diamond_patch)
ax.text(26.5, 26.5, "RabbitMQ 3.12", color=C_TEXT_TITLE, fontsize=9.2, fontweight='bold', ha='center', va='center', zorder=4)
ax.text(26.5, 24.8, "Direct Exchange\nnotification.exchange\nrecommendation.exchange", color=C_TEXT_SUB, fontsize=6.8, ha='center', va='center', zorder=4)
ax.text(26.5, 21.8, "DLX / DLQ + 3-Stage Retry", color=C_ACCENT_YELLOW, fontsize=6.5, fontweight='bold', ha='center', va='center', zorder=4)

# Right Container: Persistence Layer
draw_container(52, 19.0, 43, 25.0, "Persistence & Storage Layer", C_ACCENT_GREEN)

draw_node(55, 34.5, 37, 7.5, "MongoDB 7 (Document Store)",
          "Audit Logs · Notification Templates · Room Logs\nDelivery State Tracking · Session Records\nConfigured Hashed Shard Key on user_id",
          "ReplicaSet: Primary + Secondary", ":27017", border_color=C_ACCENT_GREEN)

draw_node(55, 26.5, 37, 7.5, "PostgreSQL 16 + pgvector (ACID)",
          "Transactional Ledgers · Auth · Cap-Table Math\nUser Records · Vector Column: vector(1536)\nCosine HNSW Graph Index (vector_cosine_ops)",
          "Connection Pooling: pool_recycle=300", ":5432", border_color=C_ACCENT_BLUE)

draw_node(55, 20.0, 37, 5.8, "S3 / Supabase Object Storage Vault",
          "Encrypted Pitch Decks · Term Sheets · Diligence Vault\nZero-Proxy Streaming via Direct Pre-Signed URLs",
          "AES-256 Server-Side Encryption", "Storage API", border_color=C_ACCENT_YELLOW)

# ── Routing Connectors Between Services & Data ──
draw_arrow(33.0, 48.0, 26.5, 42.0, "Cache Results", color=C_ACCENT_GREEN)
draw_arrow(33.0, 48.0, 55.0, 30.5, "Vector Indexing", rad=0.15, color=C_ACCENT_BLUE)
draw_arrow(68.0, 48.0, 45.0, 38.0, "State Share (Redis Adapter)", rad=-0.22, color=C_ACCENT_PURPLE)
draw_arrow(7.0, 48.0, 17.5, 25.5, "Consume Events", rad=-0.4, color=C_ACCENT_YELLOW)
draw_arrow(15.0, 48.0, 55.0, 38.5, "Templates & Audits", rad=-0.12, color=C_TEXT_SUB)
draw_arrow(66.0, 65.0, 75.0, 34.0, "Read/Write Transactions", rad=0.25, color=C_ACCENT_GREEN)

# ── TIER 6: GITOPS CI/CD & KUBERNETES ORCHESTRATION (y: 6.5 to 16.5) ──
draw_container(5, 6.5, 90, 10.5, "DevOps, GitOps CI/CD & Cluster Orchestration", C_ACCENT_CYAN)

draw_node(7, 7.8, 15, 7.5, "Git Commit", "Push to main branch\nTriggers Docker Matrix\nSemantic Versioning", "GitHub Actions")
draw_node(24.5, 7.8, 17, 7.5, "GitHub Actions", "9 Parallel Docker Builds\nSHA-Tagged Images\nManifest Auto-Patch (sed)", "Build Matrix: 9 Jobs")
draw_node(44, 7.8, 15.5, 7.5, "Docker Hub", "Immutable Container\nRegistry Images\ngourav1310/founderhq_*", "Image Registry")
draw_node(62, 7.8, 16, 7.5, "ArgoCD GitOps", "Declarative K8s Sync\nAuto-Prune & Self-Heal\nSync Drift Correction", "Target: K8s Cluster")
draw_node(80.5, 7.8, 12.5, 7.5, "Kubernetes", "HPA 2→6 Pods\nPVC Volumes\nZero-Downtime", "founderhq-ns")

draw_arrow(22.0, 11.5, 24.5, 11.5, "", color=C_ACCENT_CYAN)
draw_arrow(41.5, 11.5, 44.0, 11.5, "", color=C_ACCENT_CYAN)
draw_arrow(59.5, 11.5, 62.0, 11.5, "", color=C_ACCENT_CYAN)
draw_arrow(78.0, 11.5, 80.5, 11.5, "", color=C_ACCENT_CYAN)

# ── FOOTER HIGHLIGHTS ──
ax.text(5, 3.0, "PRODUCTION HIGHLIGHTS:", color=C_TEXT_TITLE, fontsize=8, fontweight='bold')
ax.text(5, 1.4, "• S3 Pre-Signed Direct Uploads (0 RAM buffer)   • Socket.io Multi-Pod Sync via Redis Pub/Sub   • pgvector HNSW Cosine Index (<15ms)   • 3-Stage TTL Delay Queues & DLX",
        color=C_TEXT_SUB, fontsize=7.2)

plt.tight_layout()
output_path = r"c:\Users\Acer\Desktop\FounderHq\system_design_diagram.png"
plt.savefig(output_path, dpi=300, facecolor=fig.get_facecolor(), edgecolor='none', bbox_inches='tight')
plt.close()
print("High-res blueprint generated:", output_path)
