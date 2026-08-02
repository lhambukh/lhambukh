import { getToken } from '../auth/tokenStorage';

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL || '';

async function request<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE}/api${path}`, { ...options, headers });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg = (data && (data.detail || data.message)) || `Request failed (${res.status})`;
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
  return data as T;
}

export const api = {
  get: <T = any>(p: string) => request<T>(p, { method: 'GET' }),
  post: <T = any>(p: string, body?: any) => request<T>(p, { method: 'POST', body: body ? JSON.stringify(body) : undefined }),
  put: <T = any>(p: string, body?: any) => request<T>(p, { method: 'PUT', body: body ? JSON.stringify(body) : undefined }),
  del: <T = any>(p: string) => request<T>(p, { method: 'DELETE' }),
};

export type PublicUser = {
  id: string;
  email: string;
  display_name: string;
  avatar_key: string;
  role: string;
};

export type Connection = {
  id: string;
  other_user: PublicUser;
  created_at: string;
};

export type LetterBlock = {
  id?: string;
  block_type: 'text' | 'image' | 'text_image';
  block_order: number;
  text_content?: string;
  font_family?: string;
  font_size?: number;
  text_color?: string;
  background_color?: string | null;
  text_alignment?: 'left' | 'center' | 'right';
  is_bold?: boolean;
  is_italic?: boolean;
  is_underlined?: boolean;
  image_data?: string | null;
  image_caption?: string;
  image_style?: 'rounded' | 'square' | 'polaroid';
  image_size?: 'small' | 'medium' | 'large';
  layout_type?:
    | 'text_only'
    | 'image_only'
    | 'image_above_text'
    | 'image_below_text'
    | 'image_left_text_right'
    | 'text_left_image_right';
};

export type Letter = {
  id: string;
  connection_id?: string;
  sender_id: string;
  recipient_id: string;
  title: string;
  greeting?: string;
  closing_message?: string;
  signature?: string;
  paper_theme?: string;
  status: 'draft' | 'sent';
  reply_to_letter_id?: string | null;
  read_at?: string | null;
  sent_at?: string | null;
  created_at?: string;
  updated_at?: string;
  blocks: LetterBlock[];
  sender?: PublicUser;
  recipient?: PublicUser;
};

export type Invitation = {
  id: string;
  invitation_code: string;
  status: 'pending' | 'accepted' | 'expired' | 'cancelled';
  created_by: string;
  accepted_by?: string | null;
  expires_at?: string;
  created_at?: string;
  accepted_at?: string | null;
};
