import os
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable
)
from reportlab.pdfgen import canvas

class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super(NumberedCanvas, self).__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super(NumberedCanvas, self).showPage()
        super(NumberedCanvas, self).save()

    def draw_page_decorations(self, page_count):
        self.saveState()
        self.setFont("Helvetica", 8)
        self.setFillColor(colors.HexColor("#718096"))
        
        # Header (on later pages)
        if self._pageNumber > 1:
            self.drawString(54, 750, "Startup Command Center — Production System Design Architecture")
            self.setStrokeColor(colors.HexColor("#E2E8F0"))
            self.setLineWidth(0.5)
            self.line(54, 742, 558, 742)

        # Footer
        footer_text = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(558, 36, footer_text)
        self.drawString(54, 36, "CONFIDENTIAL & ARCHITECTURAL OVERVIEW — SIDE PROJECT SPECIFICATION")
        self.setStrokeColor(colors.HexColor("#E2E8F0"))
        self.setLineWidth(0.5)
        self.line(54, 48, 558, 48)
        self.restoreState()

def build_pdf(filename="system_design_architecture.pdf"):
    doc = SimpleDocTemplate(
        filename,
        pagesize=letter,
        leftMargin=54,
        rightMargin=54,
        topMargin=54,
        bottomMargin=54
    )

    styles = getSampleStyleSheet()

    # Custom styles
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Heading1'],
        fontName='Helvetica-Bold',
        fontSize=24,
        leading=28,
        textColor=colors.HexColor("#0F172A"),
        spaceAfter=6
    )

    subtitle_style = ParagraphStyle(
        'DocSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=11,
        leading=16,
        textColor=colors.HexColor("#475569"),
        spaceAfter=15
    )

    h1_style = ParagraphStyle(
        'SectionHeading',
        parent=styles['Heading2'],
        fontName='Helvetica-Bold',
        fontSize=14,
        leading=18,
        textColor=colors.HexColor("#1E293B"),
        spaceBefore=14,
        spaceAfter=8,
        keepWithNext=True
    )

    h2_style = ParagraphStyle(
        'SubSectionHeading',
        parent=styles['Heading3'],
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=15,
        textColor=colors.HexColor("#2563EB"),
        spaceBefore=8,
        spaceAfter=4,
        keepWithNext=True
    )

    body_style = ParagraphStyle(
        'Body',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9.5,
        leading=14,
        textColor=colors.HexColor("#334155"),
        spaceAfter=6
    )

    bullet_style = ParagraphStyle(
        'BulletText',
        parent=body_style,
        leftIndent=14,
        bulletIndent=4,
        spaceAfter=4
    )

    code_style = ParagraphStyle(
        'CodeSnippet',
        parent=styles['Normal'],
        fontName='Courier',
        fontSize=8,
        leading=11,
        textColor=colors.HexColor("#0F172A")
    )

    callout_style = ParagraphStyle(
        'CalloutText',
        parent=body_style,
        fontName='Helvetica-Oblique',
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#1E3A8A")
    )

    table_header_style = ParagraphStyle(
        'TableHeader',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8.5,
        leading=11,
        textColor=colors.white
    )

    table_cell_style = ParagraphStyle(
        'TableCell',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8,
        leading=11,
        textColor=colors.HexColor("#1E293B")
    )

    table_code_style = ParagraphStyle(
        'TableCode',
        parent=styles['Normal'],
        fontName='Courier-Bold',
        fontSize=7.5,
        leading=10,
        textColor=colors.HexColor("#0369A1")
    )

    story = []

    # Title & Metadata
    story.append(Paragraph("System Architecture & Scalability Blueprint", title_style))
    story.append(Paragraph("A Deep Dive into Building a Polyglot Distributed Startup Operating System | Real-World Engineering Decisions", subtitle_style))
    story.append(HRFlowable(width="100%", thickness=1.5, color=colors.HexColor("#2563EB"), spaceBefore=0, spaceAfter=14))

    # Executive Overview
    story.append(Paragraph("1. Executive Summary & Problem Space", h1_style))
    story.append(Paragraph(
        "Early-stage tech startups struggle with fragmented tooling: video calls occur in Google Meet/Zoom, pitch decks reside in Drive, cap tables in spreadsheets, and investor correspondence in silos. "
        "This project was designed as a high-throughput, unified <b>Startup Command Center</b>. "
        "Rather than building a standard monolith, the system was engineered around distributed systems principles: loose coupling, horizontal scaling, multi-layer caching, event-driven task distribution, and resilient fallback patterns.",
        body_style
    ))

    # System Architecture Highlights
    story.append(Paragraph("2. Architectural Blueprint & Layer Breakdown", h1_style))
    
    tier_data = [
        [Paragraph("Tier / Layer", table_header_style), Paragraph("Technologies & Components", table_header_style), Paragraph("Key Engineering Role", table_header_style)],
        
        [Paragraph("<b>Client Tier</b>", table_cell_style), 
         Paragraph("Next.js 16 (Web), Flutter (Mobile), Next.js Admin Panel", table_cell_style), 
         Paragraph("SSR/ISR for search indexing, Riverpod state on mobile, biometric security.", table_cell_style)],
        
        [Paragraph("<b>Edge & CDN</b>", table_cell_style), 
         Paragraph("CloudFront / CDN Edge, Pre-signed URL generation", table_cell_style), 
         Paragraph("Edge caching with strict TTLs; offloads all asset uploads directly to S3/Supabase bypassing backend memory limits.", table_cell_style)],
        
        [Paragraph("<b>API Gateway & L7 Routing</b>", table_cell_style), 
         Paragraph("Kubernetes NGINX Ingress, HPA (2 to 6 pods)", table_cell_style), 
         Paragraph("Path-based reverse proxy, SSL termination, sticky WebSocket upgrading, per-IP rate limiting (sliding window).", table_cell_style)],
        
        [Paragraph("<b>Core Application Service</b>", table_cell_style), 
         Paragraph("FastAPI (Python 3.11), SQLAlchemy, Beanie", table_cell_style), 
         Paragraph("Orchestrates transaction pipelines, JWT RBAC verification, background task schedulers, and AMQP event emission.", table_cell_style)],

        [Paragraph("<b>Real-time & Video</b>", table_cell_style), 
         Paragraph("Huddle WebRTC (Node.js), Fundraise WS (Node.js)", table_cell_style), 
         Paragraph("Mesh WebRTC signaling (STUN/ICE), live investor room presence, Socket.io Redis adapter for cross-pod broadcast.", table_cell_style)],

        [Paragraph("<b>AI & Recommendation</b>", table_cell_style), 
         Paragraph("Gemini 2.5 Flash, SentenceTransformer, pgvector", table_cell_style), 
         Paragraph("5-step tool-calling agent loop, 384d semantic embeddings (zero-padded to 1536d), HNSW cosine nearest-neighbor search.", table_cell_style)],

        [Paragraph("<b>Asynchronous Messaging</b>", table_cell_style), 
         Paragraph("RabbitMQ 3.12 (Direct Exchange, DLX, TTL Queues)", table_cell_style), 
         Paragraph("Decouples notifications & embedding updates. 3-stage exponential backoff retry (10s, 30s, 60s) before DLQ.", table_cell_style)],

        [Paragraph("<b>Polyglot Data Layer</b>", table_cell_style), 
         Paragraph("PostgreSQL 16 (pgvector), MongoDB 7, Redis 7", table_cell_style), 
         Paragraph("Postgres for ACID compliance and vector search; MongoDB for flexible audit logs & sessions; Redis for L2 caching.", table_cell_style)]
    ]

    tier_table = Table(tier_data, colWidths=[100, 180, 224])
    tier_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor("#1E293B")),
        ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.HexColor("#F8FAFC"), colors.white]),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
        ('TOPPADDING', (0, 0), (-1, -1), 5),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
    ]))
    story.append(tier_table)
    story.append(Spacer(1, 12))

    # Real World Engineering Bottlenecks & Solutions
    story.append(Paragraph("3. Real Bottlenecks Encountered & Engineering Solutions", h1_style))
    story.append(Paragraph(
        "Instead of textbook theory, the design was shaped by actual stress points discovered during implementation:",
        body_style
    ))

    bottlenecks = [
        ("Bottleneck 1: Large File Uploads Choking API Memory",
         "Initial Approach: Multipart file uploads sent directly to FastAPI backend -> buffered in RAM -> pushed to S3.<br/>"
         "Failure: Video pitch decks (80MB+) caused worker OOM (Out Of Memory) crashes and blocked event loops.<br/>"
         "<b>Solution: S3 Pre-Signed URL Architecture.</b> The client requests an upload authorization token from the backend. The backend signs a time-limited (15-min) PUT URL and returns it. The client uploads directly to object storage. Zero payload bytes touch the API server."),

        ("Bottleneck 2: WebSocket State Lost Across Kubernetes Pods",
         "Initial Approach: In-memory Socket.io maps tracking participant presence inside a single container.<br/>"
         "Failure: Scaling pods with Kubernetes HPA broke room state—User A on Pod 1 could not receive events from User B on Pod 2.<br/>"
         "<b>Solution: Redis Pub/Sub Adapter.</b> Integrated @socket.io/redis-adapter. Emitted events are published to Redis channels and fan out across all active pods, enabling seamless horizontal pod autoscaling without dropped sessions."),

        ("Bottleneck 3: Embedding Re-computation Overhead",
         "Initial Approach: Recalculating 384-dimensional SentenceTransformer embeddings on every user edit.<br/>"
         "Failure: Users updating small bio details spiked CPU to 100% and degraded API response times.<br/>"
         "<b>Solution: Content Hashing & Event Deduplication.</b> RabbitMQ events include a SHA-256 hash of payload text. The consumer checks the stored content_hash before executing the PyTorch model. If unchanged, the embedding step is bypassed immediately."),

        ("Bottleneck 4: Poison Messages Blocking Background Consumers",
         "Initial Approach: Standard RabbitMQ consumer retrying failed emails immediately in a loop.<br/>"
         "Failure: Invalid email addresses caused unhandled exceptions, stalling the queue and delaying all subsequent notifications.<br/>"
         "<b>Solution: Exponential Backoff Retry with Dead-Letter Exchange (DLX).</b> Configured plugin-free retry using TTL delay queues (10s -> 30s -> 60s). When max retries (3) are exceeded, messages are routed to notification.dlq for offline investigation without blocking live traffic.")
    ]

    for title, desc in bottlenecks:
        story.append(Paragraph(title, h2_style))
        story.append(Paragraph(desc, body_style))
        story.append(Spacer(1, 4))

    story.append(PageBreak())

    # Deep Dive: Data & Caching Strategy
    story.append(Paragraph("4. Storage, Vector Indexing & Caching Strategy", h1_style))
    
    story.append(Paragraph("Multi-Layer Caching (L1 & L2)", h2_style))
    story.append(Paragraph(
        "A two-tier cache prevents database thrashing: <b>L1 In-Memory Cache</b> (sliding-window rate limiter & hot routes) + <b>L2 Redis Cache</b> for semantic query results and match scores. "
        "Cache keys are generated using <i>SHA-256 hashes of normalized query strings</i> (e.g. <code>recommendation:search-leads:{userId}:{queryHash}</code>) with a 3600-second TTL. "
        "When an update occurs, intelligent invalidation purges dependent keys while falling back gracefully to PostgreSQL if Redis is unreachable.",
        body_style
    ))

    story.append(Paragraph("Vector Search with pgvector & HNSW", h2_style))
    story.append(Paragraph(
        "Investor-to-startup discovery utilizes <code>pgvector</code> inside PostgreSQL 16. "
        "Embeddings are indexed using <b>Hierarchical Navigable Small World (HNSW)</b> graphs with cosine distance operators (<code>vector_cosine_ops</code>). "
        "Query latency for top-200 candidate retrieval stays below 15ms. Final matching incorporates a compound scoring formula: "
        "<code>Score = (Cosine_Similarity * 50) + Role_Bonus(20) + (Shared_Interests * 5)</code>.",
        body_style
    ))

    # Sharding & Scaling Strategy (Current & Future)
    story.append(Paragraph("5. Sharding, Partitioning & Scaling Horizons", h1_style))
    story.append(Paragraph(
        "To ensure sustainable scale as startup records and telemetry grow into millions of documents:",
        body_style
    ))

    scaling_points = [
        "<b>MongoDB Sharding Strategy:</b> Configured with a shard key on <code>user_id</code> (hashed) for high-write collections (UserActivityLog, DeliveryLog, AuditLog). Ensures even distribution across shard chunks without hot-spotting.",
        "<b>PostgreSQL Table Partitioning:</b> Declarative range/list partitioning on the <code>leads</code> table based on <code>industry</code> and creation quarter, preventing sequential index bloat on historical deal data.",
        "<b>Read/Write Replica Splitting:</b> Connection pooling configured with <code>pool_pre_ping=True</code> and <code>pool_recycle=300</code>, ready for master-replica read routing via PgBouncer.",
        "<b>Zero-Downtime GitOps:</b> GitHub Actions runs a 9-container matrix build, tags images with commit SHAs, patches Kubernetes manifests, and ArgoCD performs automated declarative syncs with self-healing and auto-pruning."
    ]

    for sp in scaling_points:
        story.append(Paragraph(f"• {sp}", bullet_style))

    story.append(Spacer(1, 8))

    # Future Architectural Additions
    story.append(Paragraph("6. Future Production Architecture Roadmap", h1_style))
    
    roadmap_data = [
        [Paragraph("Milestone", table_header_style), Paragraph("Component", table_header_style), Paragraph("Expected Impact", table_header_style)],
        [Paragraph("Phase 1", table_cell_style), Paragraph("gRPC Transport", table_cell_style), Paragraph("Replace internal HTTP between Core and Agentic service with Protobuf for 5x lower inter-service latency.", table_cell_style)],
        [Paragraph("Phase 2", table_cell_style), Paragraph("Service Mesh (Istio)", table_cell_style), Paragraph("Automatic mTLS between all K8s pods, distributed tracing, canary traffic shaping, and circuit breakers.", table_cell_style)],
        [Paragraph("Phase 3", table_cell_style), Paragraph("CQRS & Event Sourcing", table_cell_style), Paragraph("Decouple read-heavy founder dashboards into Redis/Elasticsearch materialized views updated via Kafka/RabbitMQ events.", table_cell_style)],
        [Paragraph("Phase 4", table_cell_style), Paragraph("Prometheus & OpenTelemetry", table_cell_style), Paragraph("End-to-end distributed tracing across Next.js -> Ingress -> FastAPI -> RabbitMQ -> Worker with Jaeger.", table_cell_style)]
    ]

    roadmap_table = Table(roadmap_data, colWidths=[65, 135, 304])
    roadmap_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor("#0F172A")),
        ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.HexColor("#F8FAFC"), colors.white]),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
        ('TOPPADDING', (0, 0), (-1, -1), 4),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
    ]))
    story.append(roadmap_table)

    story.append(Spacer(1, 14))
    story.append(Paragraph("Summary Conclusion", h2_style))
    story.append(Paragraph(
        "By grounding architectural design in actual performance bottlenecks rather than theoretical buzzwords, "
        "the resulting system achieves high resilience, sub-50ms query response times, fault-isolated asynchronous pipelines, and hands-off automated delivery.",
        callout_style
    ))

    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"PDF successfully built: {filename}")

if __name__ == "__main__":
    output_path = r"c:\Users\Acer\Desktop\FounderHq\system_design_architecture.pdf"
    build_pdf(output_path)
