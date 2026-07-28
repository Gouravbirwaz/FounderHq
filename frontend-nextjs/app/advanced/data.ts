import { GrillerPersona } from "./types";

export const grillerPersonas: GrillerPersona[] = [
  {
    id: "vikram",
    name: "Vikram Singh",
    title: "Partner, Growth Capital",
    firm: "Sequoia India",
    avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&h=200&fit=crop",
    style: "Data-Driven Pragmatist",
    bio: "Former operator at 3 unicorns. Obsessed with unit economics, LTV/CAC ratios, and cohort retention curves. Will grill you on payback periods and customer acquisition costs.",
    initialMessage: "Welcome to the boardroom. I've reviewed your pitch deck. Before we proceed, I need to understand your unit economics deeply. Walk me through your LTV and CAC metrics."
  },
  {
    id: "garry",
    name: "Garry Chen",
    title: "Managing Director, Early Stage",
    firm: "Accel Partners",
    avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200&h=200&fit=crop",
    style: "Product Visionary",
    bio: "Serial entrepreneur and angel. Loves betting on big ideas and founders with momentum. More interested in product-market fit than perfect metrics. Asks tough questions about your competitive moat.",
    initialMessage: "Impressive team. But here's my question: what's the unfair advantage that competitors can't replicate in 18 months? Show me your technical moat."
  },
  {
    id: "aarav",
    name: "Aarav Patel",
    title: "Founding Partner, Moonshot Fund",
    firm: "Elevation Capital",
    avatar: "https://images.unsplash.com/photo-1519345291846-298788264685?w=200&h=200&fit=crop",
    style: "Sci-Fi Architect",
    bio: "AI researcher turned investor. Dreams in TAMs measured in trillions. Less concerned with today's numbers, more interested in the exponential future. Questions everything about your long-term vision.",
    initialMessage: "Interesting concept. But why should we believe this becomes a trillion-rupee opportunity? What's the singularity moment that makes this inevitable?"
  }
];
