export interface SiteSettings {
  theme_preset: string;
  heading_font: 'sans' | 'grotesk' | 'serif';
  primary_color: string;
  accent_color: string;
  background_color: string;
  surface_color: string;
  text_color: string;
  ga_measurement_id: string;
  logo_url: string;
  hero_image_url?: string;
  stat_lives: string;
  stat_programmes: string;
  stat_volunteers: string;
  stat_delivered: string;
  contact_phone: string;
  contact_person: string;
  donation_bank: string;
  donation_account_title: string;
  donation_iban: string;
  donation_account_number: string;
  wallet_account_title: string;
  wallet_easypaisa: string;
  wallet_jazzcash: string;
  hero_eyebrow: string;
  hero_headline: string;
  hero_subheadline: string;
  hero_cta_primary: string;
  hero_cta_secondary: string;
  donate_url: string;
  about_heading: string;
  about_description: string;
  work_heading: string;
  work_description: string;
  projects_heading: string;
  projects_description: string;
  team_heading: string;
  team_description: string;
  sponsors_heading: string;
  sponsors_description: string;
  contact_heading: string;
  contact_description: string;
  instagram_url: string;
  tiktok_url: string;
  facebook_url: string;
  linkedin_url: string;
  show_instagram: boolean;
  show_tiktok: boolean;
  show_facebook: boolean;
  show_linkedin: boolean;
  show_focus: boolean;
  show_projects: boolean;
  show_team: boolean;
  show_sponsors: boolean;
  show_contact: boolean;
}

export interface FocusArea {
  id: string;
  title: string;
  description: string;
  icon: string;
  image_url: string;
  status: string;
  display_order: number;
  active: boolean;
}

export interface ProjectItem {
  id: string;
  title: string;
  category: string;
  status: string;
  location: string;
  period: string;
  summary: string;
  description: string;
  image_url: string;
  gallery_images?: string[];
  funded?: number | null;
  display_order: number;
  active: boolean;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  category: 'Leadership' | 'Core team' | 'Volunteer' | string;
  photo_url: string;
  bio: string;
  email?: string | null;
  linkedin?: string | null;
  location: string;
  display_order: number;
  active: boolean;
}

export interface PartnerItem {
  id: string;
  name: string;
  logo_url: string | null;
  website_url: string | null;
  display_order: number;
  active: boolean;
}

export type VolunteerStatus = 'Pending' | 'Approved' | 'Rejected';

export interface VolunteerRecord {
  id: string;
  volunteer_id: string;
  user_id: string;
  email: string;
  full_name: string;
  phone: string;
  city: string;
  role_title: string;
  motivation: string;
  photo_url: string;
  status: VolunteerStatus;
  member_since: string;
  created_at: string;
}

export interface PublicVolunteerVerification {
  found: boolean;
  verified: boolean;
  volunteer_id: string;
  full_name?: string;
  role_title?: string;
  city?: string;
  status?: VolunteerStatus;
  member_since?: string;
  photo_url?: string;
}

export type InquiryStatus = 'Unread' | 'Read' | 'Replied' | 'Archived';

export interface ContactInquiryItem {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: InquiryStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface ActivityLogEntry {
  id: string;
  actorEmail: string;
  action: string;
  category: 'auth' | 'volunteers' | 'messages' | 'content' | 'theme' | 'backup';
  target: string;
  details?: string;
  createdAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
  role: 'volunteer' | 'admin';
  expiresAt?: number;
}

export interface MediaVariantInfo {
  width?: number;
  height?: number;
  sm?: string;
  md?: string;
}

export interface SiteData {
  settings: SiteSettings;
  focusAreas: FocusArea[];
  projects: ProjectItem[];
  team: TeamMember[];
  partners: PartnerItem[];
  mediaVariants?: Record<string, MediaVariantInfo>;
}
