export interface User {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  avatar_url?: string | null;
  phone?: string;
  campus?: string;
  preferred_contact?: 'in_app' | 'email' | 'phone';
  email_notifications?: number;
  push_notifications?: number;
  is_demo?: number;
}

export interface ReportImage {
  id: string;
  url: string;
}

export interface ItemReport {
  id: string;
  user_id: string;
  type: 'lost' | 'found';
  title: string;
  category: string;
  description: string;
  brand: string;
  color: string;
  distinguishing_features: string;
  private_details?: string;
  has_private_verification?: boolean;
  location_campus: string;
  location_area: string;
  location_detail: string;
  location_address?: string;
  location_lat?: number | null;
  location_lng?: number | null;
  location_geohash?: string;
  event_date: string;
  contact_preference?: string;
  handover_availability?: string;
  current_item_status?: string;
  status: string;
  flagged?: boolean;
  ai_tags: string[];
  ai_summary?: string;
  is_demo?: boolean;
  is_owner?: boolean;
  created_at: string;
  updated_at: string;
  images: ReportImage[];
}

export interface MatchSummary {
  id: string;
  overall_score: number;
  image_score: number;
  description_score: number;
  location_score: number;
  time_score: number;
  category_score?: number;
  distance_meters?: number | null;
  explanation?: string[];
  summary_reason: string;
  status: string;
  lost_report_id: string;
  found_report_id: string;
  lost_title?: string;
  found_title?: string;
  category?: string;
  location?: string;
  date?: string;
  image_url?: string | null;
  is_owner_of_lost?: boolean;
  can_verify?: boolean;
  verification?: { id: string; status: string; confidence_score: number } | null;
  recovery?: { id: string; status: string } | null;
  lost_report?: {
    id: string;
    title: string;
    category: string;
    description: string;
    brand: string;
    color: string;
    distinguishing_features: string;
    location_campus: string;
    location_area: string;
    event_date: string;
    status: string;
    image_url: string | null;
  };
  found_report?: {
    id: string;
    title: string;
    category: string;
    description: string;
    brand: string;
    color: string;
    distinguishing_features: string;
    location_campus: string;
    location_area: string;
    event_date: string;
    status: string;
    handover_availability: string;
    image_url: string | null;
  };
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  action_label: string;
  action_url: string;
  related_id: string;
  read: boolean;
  created_at: string;
}

export interface AssistantToolCall {
  tool: string;
  label: string;
  status: 'completed' | 'needs_confirmation';
  summary: string;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  imageUrl?: string | null;
  toolCalls?: AssistantToolCall[];
  matches?: Array<{
    matchId: string;
    score: number;
    title: string;
    category: string;
    location: string;
    imageUrl: string | null;
    summaryReason: string;
    status: string;
    foundReportId: string;
    lostReportId: string;
  }>;
  reports?: Array<{
    id: string;
    type: string;
    title: string;
    category: string;
    status: string;
    location: string;
    date: string;
    imageUrl: string | null;
  }>;
  suggestedActions?: Array<{ label: string; prompt?: string; href?: string }>;
  pendingConfirmation?: {
    action: string;
    title: string;
    description: string;
    payload: Record<string, unknown>;
  };
  createdAt: string;
}

export interface RecoveryCase {
  id: string;
  match_id: string;
  lost_report_id: string;
  found_report_id: string;
  lost_title: string;
  found_title: string;
  category: string;
  lost_area?: string;
  found_area?: string;
  owner_name: string;
  finder_name: string;
  owner_email?: string;
  finder_email?: string;
  status: string;
  handover_location: string;
  handover_time: string;
  handover_notes: string;
  handover_availability?: string;
  owner_confirmed: boolean;
  finder_confirmed: boolean;
  timeline: Array<{ status: string; label: string; timestamp: string; actor: string }>;
  messages: Array<{ id: string; sender_id: string; sender_name: string; text: string; timestamp: string }>;
  image_url: string | null;
  viewer_role: 'owner' | 'finder' | 'admin';
  updated_at: string;
}
