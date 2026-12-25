import { ServicePillar } from '../types';
import {
  SERVICES,
  getServiceByPillarId as _getByPillar,
  getServiceBySlug as _getBySlug,
} from './services.js';

export type DeliverableIconKey =
  | 'code'
  | 'smartphone'
  | 'layers'
  | 'gauge'
  | 'network'
  | 'wifi'
  | 'gitbranch'
  | 'activity'
  | 'shield'
  | 'lock'
  | 'scan'
  | 'filecheck'
  | 'cpu'
  | 'workflow'
  | 'message'
  | 'sparkles'
  | 'server'
  | 'harddrive'
  | 'database'
  | 'refresh';

export interface ServiceDeliverable {
  icon: DeliverableIconKey;
  title: string;
  detail: string;
}

export interface WorkflowStep {
  step: string;
  title: string;
  summary: string;
}

export interface AmcTier {
  name: 'Standard' | 'Business' | 'Enterprise';
  audience: string;
  annualPrice: string;
  slaResponse: string;
  featured?: boolean;
  includes: string[];
}

export interface ServiceAccentTheme {
  name: string;
  primary: string;
  softBg: string;
  cardBg: string;
  badgeBg: string;
  badgeText: string;
  gradientText: string;
  buttonBg: string;
  borderSoft: string;
  iconBg: string;
  iconText: string;
}

export interface ServiceCatalogItem {
  slug: string;
  index: string;
  id: ServicePillar;
  shortTitle: string;
  navDescription: string;
  headline: string;
  punchline: string;
  heroSummary: string;
  sacCode: string;
  image: string;
  imageAlt: string;
  accent: ServiceAccentTheme;
  highlightMetric: { value: string; label: string };
  deliverables: ServiceDeliverable[];
  workflow: WorkflowStep[];
  techStack: string[];
  amcTiers: AmcTier[];
}

export const SERVICES_CATALOG = SERVICES as unknown as ServiceCatalogItem[];

export function getServiceBySlug(slug: string): ServiceCatalogItem | undefined {
  return _getBySlug(slug) as unknown as ServiceCatalogItem | undefined;
}

export function getServiceByPillarId(id: ServicePillar): ServiceCatalogItem | undefined {
  return _getByPillar(id) as unknown as ServiceCatalogItem | undefined;
}
