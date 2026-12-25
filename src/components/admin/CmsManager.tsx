import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Edit3,
  Copy,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  ExternalLink,
  RotateCcw,
  Save,
  Upload,
  Search,
  UserPlus,
  Layers,
  History,
  Check,
  Image as ImageIcon,
} from 'lucide-react';
import {
  BlogPost,
  CmsPage,
  CmsService,
  EnterpriseStoreState,
  FooterColumn,
  MediaItem,
  NavItem,
  PageSection,
  PortfolioProject,
  SectionBlockItem,
  SectionBlockType,
  SolutionItem,
  TechnologyItem,
} from '../../types/enterprise';
import { DEFAULT_THEME } from '../../data/cmsDefaults';
import { isSafeUrl, mutateEnterpriseState } from '../../services/platformStore';
import { todayISO } from '../../utils/formatters';
import { SafeImage } from '../SafeImage';
import {
  AdminConfirmModal,
  btnAccentCls,
  btnIconCls,
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  EmptyState,
  InlineNotice,
  inputCls,
  labelCls,
  ModalShell,
  SectionHeader,
  selectCls,
  slugify,
  StatusText,
  textareaCls,
  uid,
} from './AdminUi';

const BLOCK_CATALOG: { type: SectionBlockType; label: string; desc: string }[] = [
  { type: 'hero', label: 'Hero Showcase', desc: 'Full-width headline, CTAs, and studio visual' },
  { type: 'company_intro', label: 'Company Intro', desc: 'Editorial intro band with mission copy' },
  { type: 'split_media', label: 'Split Media + Copy', desc: 'Two-column text paired with photography' },
  { type: 'service_showcase', label: 'Services Showcase', desc: 'Dynamic showcase of featured services' },
  { type: 'technology_ecosystem', label: 'Technology Ecosystem', desc: 'Grid of platforms & tools' },
  { type: 'business_solutions', label: 'Business Solutions', desc: 'Outcome cards for industry segments' },
  { type: 'featured_projects', label: 'Featured Projects', desc: 'Approved portfolio case studies' },
  { type: 'why_us', label: 'Why codiCature', desc: 'Key value propositions band' },
  { type: 'bento_grid', label: 'Bento Grid', desc: 'Multi-card visual highlight layout' },
  { type: 'process_steps', label: 'Process Steps', desc: 'Numbered delivery workflow' },
  { type: 'timeline', label: 'Timeline', desc: 'Chronological milestones or story' },
  { type: 'team_members', label: 'Team / Locations', desc: 'Studio locations or team profiles' },
  { type: 'stats', label: 'Metrics Row', desc: 'Editable factual indicators' },
  { type: 'horizontal_features', label: 'Horizontal Features', desc: 'Clean feature highlights row' },
  { type: 'faq_accordion', label: 'FAQ Accordion', desc: 'Expandable Q&A items' },
  { type: 'insights_feed', label: 'Insights Feed', desc: 'Latest published blog articles' },
  { type: 'contact_cta', label: 'Contact CTA Band', desc: 'High-contrast conversion section' },
  { type: 'contact_form', label: 'Enquiry Form', desc: 'Embedded CRM enquiry capture' },
  { type: 'rich_text', label: 'Rich Editorial Text', desc: 'Long-form policies or articles' },
  { type: 'divider', label: 'Divider', desc: 'Subtle horizontal section break' },
];

// =========================================================================
// 1. PAGES & VISUAL PAGE BUILDER
// =========================================================================
export function PagesBuilderPanel({
  state,
  onNavigate,
}: {
  state: EnterpriseStoreState;
  onNavigate: (path: string) => void;
}) {
  const [selectedPageId, setSelectedPageId] = useState<string>(state.pages[0]?.id || '');
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [showAddBlock, setShowAddBlock] = useState(false);
  const [showNewPage, setShowNewPage] = useState(false);
  const [showRevisions, setShowRevisions] = useState(false);
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [newPage, setNewPage] = useState({
    title: '',
    slug: '',
    template: 'landing' as CmsPage['template'],
    status: 'draft' as CmsPage['status'],
  });

  const activePage = state.pages.find((p) => p.id === selectedPageId) || state.pages[0];
  const editingSection = activePage?.sections.find((s) => s.id === editingSectionId) || null;

  const updatePage = (fn: (page: CmsPage) => void, auditDetails?: string) => {
    if (!activePage) return;
    mutateEnterpriseState(
      (draft) => {
        const target = draft.pages.find((p) => p.id === activePage.id);
        if (!target) return;
        fn(target);
        target.updatedAt = new Date().toISOString();
      },
      auditDetails
        ? { action: 'Update Page', module: 'CMS Pages', target: activePage.title, details: auditDetails }
        : undefined
    );
  };

  const saveRevisionSnapshot = (note: string) => {
    updatePage((page) => {
      page.revisions.unshift({
        id: uid('rev'),
        savedAt: new Date().toISOString(),
        savedBy: 'admin',
        note,
        sections: structuredClone(page.sections),
      });
      if (page.revisions.length > 20) page.revisions.length = 20;
    }, `Saved revision: ${note}`);
    setNotice({ type: 'success', text: 'Revision snapshot saved.' });
  };

  const handleCreatePage = () => {
    if (!newPage.title.trim()) return;
    const cleanSlug = slugify(newPage.slug || newPage.title);
    if (!cleanSlug) return;
    if (state.pages.some((p) => p.slug === cleanSlug)) {
      setNotice({ type: 'error', text: `Slug "/${cleanSlug}" already exists.` });
      return;
    }
    const id = uid('pg');
    const created: CmsPage = {
      id,
      title: newPage.title.trim(),
      slug: cleanSlug,
      template: newPage.template,
      status: newPage.status,
      sections: [
        {
          id: uid('sec'),
          type: 'hero',
          label: 'Hero Header',
          visible: true,
          eyebrow: 'codiCature',
          heading: newPage.title.trim(),
          subheading: 'Edit this headline and section layout directly inside the Page Builder.',
          primaryCtaText: "Let's Talk",
          primaryCtaPath: '/contact',
          alignment: 'center',
          paddingY: 'lg',
          animation: 'fade',
        },
      ],
      seo: { metaTitle: `${newPage.title.trim()} — codiCature`, metaDescription: '' },
      revisions: [],
      updatedAt: new Date().toISOString(),
    };
    mutateEnterpriseState(
      (draft) => {
        draft.pages.push(created);
      },
      { action: 'Create Page', module: 'CMS Pages', target: created.title, details: `/${created.slug}` }
    );
    setSelectedPageId(id);
    setShowNewPage(false);
    setNewPage({ title: '', slug: '', template: 'landing', status: 'draft' });
    setNotice({ type: 'success', text: `Created page "/${created.slug}".` });
  };

  const duplicatePage = (pg: CmsPage) => {
    const newId = uid('pg');
    const copy: CmsPage = {
      ...structuredClone(pg),
      id: newId,
      title: `${pg.title} (Copy)`,
      slug: `${pg.slug}-copy-${Date.now().toString().slice(-3)}`,
      status: 'draft',
      revisions: [],
      updatedAt: new Date().toISOString(),
    };
    mutateEnterpriseState(
      (draft) => {
        draft.pages.push(copy);
      },
      { action: 'Duplicate Page', module: 'CMS Pages', target: copy.title, details: `Cloned from ${pg.slug}` }
    );
    setSelectedPageId(newId);
    setNotice({ type: 'success', text: 'Page duplicated as draft.' });
  };

  const moveSection = (index: number, delta: number) => {
    updatePage((page) => {
      const targetIdx = index + delta;
      if (targetIdx < 0 || targetIdx >= page.sections.length) return;
      const [moved] = page.sections.splice(index, 1);
      page.sections.splice(targetIdx, 0, moved);
    });
  };

  const addBlock = (type: SectionBlockType) => {
    const meta = BLOCK_CATALOG.find((b) => b.type === type);
    const sec: PageSection = {
      id: uid('sec'),
      type,
      label: meta?.label || type,
      visible: true,
      eyebrow: '',
      heading: meta?.label || 'New Section',
      subheading: 'Customize this section content, alignment, media, and colors.',
      alignment: 'left',
      paddingY: 'lg',
      animation: 'fade',
      items:
        type === 'faq_accordion'
          ? [{ id: uid('it'), title: 'Sample question?', description: 'Provide a clear, factual answer.' }]
          : type === 'process_steps' || type === 'bento_grid' || type === 'why_us' || type === 'horizontal_features'
            ? [
                { id: uid('it'), title: 'First Item', description: 'Short factual description.' },
                { id: uid('it'), title: 'Second Item', description: 'Short factual description.' },
              ]
            : [],
    };
    updatePage((page) => {
      page.sections.push(sec);
    }, `Added ${type} block`);
    setShowAddBlock(false);
    setEditingSectionId(sec.id);
  };

  const updateSectionField = (patch: Partial<PageSection>) => {
    if (!editingSectionId) return;
    updatePage((page) => {
      const s = page.sections.find((sec) => sec.id === editingSectionId);
      if (s) Object.assign(s, patch);
    });
  };

  const updateSectionItem = (itemId: string, patch: Partial<SectionBlockItem>) => {
    if (!editingSection) return;
    const nextItems = (editingSection.items || []).map((it) =>
      it.id === itemId ? { ...it, ...patch } : it
    );
    updateSectionField({ items: nextItems });
  };

  return (
    <div>
      <SectionHeader
        title="Pages & Visual Page Builder"
        description="Build, reorder, preview, and version every section of the public corporate website."
        actions={
          <>
            {activePage && (
              <>
                <button
                  type="button"
                  onClick={() => setShowRevisions(true)}
                  className={btnSecondaryCls}
                >
                  <History className="w-4 h-4" /> Revisions ({activePage.revisions.length})
                </button>
                <button
                  type="button"
                  onClick={() => saveRevisionSnapshot('Manual checkpoint')}
                  className={btnSecondaryCls}
                >
                  <Save className="w-4 h-4" /> Save Snapshot
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(activePage.slug === 'home' ? '/' : `/${activePage.slug}`)}
                  className={btnAccentCls}
                >
                  <ExternalLink className="w-4 h-4" /> Preview Live
                </button>
              </>
            )}
            <button type="button" onClick={() => setShowNewPage(true)} className={btnPrimaryCls}>
              <Plus className="w-4 h-4" /> New Page
            </button>
          </>
        }
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Page List */}
        <div className={`${cardCls} xl:col-span-3 p-4 space-y-2 h-fit`}>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6E6E73] px-2 pb-1">
            Site Pages ({state.pages.length})
          </p>
          {state.pages.map((pg) => {
            const active = pg.id === activePage?.id;
            return (
              <div
                key={pg.id}
                onClick={() => {
                  setSelectedPageId(pg.id);
                  setEditingSectionId(null);
                }}
                className={`rounded-xl px-3 py-2.5 cursor-pointer transition border ${
                  active
                    ? 'bg-[#123B5D] text-white border-[#123B5D]'
                    : 'bg-white hover:bg-[#F5F5F7] text-[#1D1D1F] border-transparent'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold truncate">{pg.title}</span>
                  <span
                    className={`text-[10px] font-mono uppercase ${
                      active ? 'text-[#FFC72C]' : 'text-[#6E6E73]'
                    }`}
                  >
                    {pg.status}
                  </span>
                </div>
                <div className={`text-xs font-mono mt-0.5 truncate ${active ? 'text-white/75' : 'text-[#6E6E73]'}`}>
                  /{pg.slug === 'home' ? '' : pg.slug} · {pg.sections.length} blocks
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Active Page Settings + Block Stack */}
        {activePage ? (
          <div className="xl:col-span-9 space-y-5">
            {/* Page Meta & SEO */}
            <div className={`${cardCls} p-5`}>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h3 className="text-base font-bold text-[#1D1D1F]">Page Settings & SEO</h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => duplicatePage(activePage)}
                    className={btnSecondaryCls}
                  >
                    <Copy className="w-3.5 h-3.5" /> Duplicate
                  </button>
                  {activePage.slug !== 'home' && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(activePage.id)}
                      className={btnIconCls}
                      aria-label="Delete page"
                    >
                      <Trash2 className="w-4 h-4 text-[#DC2626]" />
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label className={labelCls}>Title</label>
                  <input
                    className={inputCls}
                    value={activePage.title}
                    onChange={(e) => updatePage((p) => { p.title = e.target.value; })}
                  />
                </div>
                <div>
                  <label className={labelCls}>URL Slug</label>
                  <input
                    className={`${inputCls} font-mono`}
                    disabled={activePage.slug === 'home'}
                    value={activePage.slug}
                    onChange={(e) => updatePage((p) => { p.slug = slugify(e.target.value); })}
                  />
                </div>
                <div>
                  <label className={labelCls}>Status</label>
                  <select
                    className={selectCls}
                    value={activePage.status}
                    onChange={(e) =>
                      updatePage((p) => {
                        p.status = e.target.value as CmsPage['status'];
                      }, `Status set to ${e.target.value}`)
                    }
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Template</label>
                  <select
                    className={selectCls}
                    value={activePage.template}
                    onChange={(e) =>
                      updatePage((p) => {
                        p.template = e.target.value as CmsPage['template'];
                      })
                    }
                  >
                    <option value="home">Home</option>
                    <option value="landing">Landing</option>
                    <option value="editorial">Editorial</option>
                    <option value="legal">Legal</option>
                    <option value="contact">Contact</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className={labelCls}>SEO Meta Title</label>
                  <input
                    className={inputCls}
                    value={activePage.seo.metaTitle}
                    onChange={(e) =>
                      updatePage((p) => {
                        p.seo.metaTitle = e.target.value;
                      })
                    }
                  />
                </div>
                <div className="md:col-span-2">
                  <label className={labelCls}>SEO Meta Description</label>
                  <input
                    className={inputCls}
                    value={activePage.seo.metaDescription}
                    onChange={(e) =>
                      updatePage((p) => {
                        p.seo.metaDescription = e.target.value;
                      })
                    }
                  />
                </div>
              </div>
            </div>

            {/* Section Blocks List */}
            <div className={`${cardCls} p-5`}>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-base font-bold text-[#1D1D1F] flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#007AFF]" /> Page Sections ({activePage.sections.length})
                  </h3>
                  <p className="text-xs text-[#6E6E73]">
                    Reorder, toggle visibility, duplicate, or click any block to customize its content and design.
                  </p>
                </div>
                <button type="button" onClick={() => setShowAddBlock(true)} className={btnPrimaryCls}>
                  <Plus className="w-4 h-4" /> Add Section Block
                </button>
              </div>

              <div className="space-y-2.5">
                {activePage.sections.map((sec, idx) => (
                  <div
                    key={sec.id}
                    className={`rounded-2xl border p-4 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      sec.visible
                        ? 'border-[#1D1D1F]/10 bg-[#F5F5F7]/50 hover:bg-[#F5F5F7]'
                        : 'border-dashed border-[#1D1D1F]/15 bg-white opacity-60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono text-[#6E6E73]">{String(idx + 1).padStart(2, '0')}</span>
                        <span className="text-sm font-bold text-[#1D1D1F] truncate">
                          {sec.label || sec.heading || sec.type}
                        </span>
                        <span className="text-[11px] font-mono text-[#007AFF]">{sec.type}</span>
                        {!sec.visible && <span className="text-[11px] text-[#B45309] font-medium">Hidden</span>}
                      </div>
                      {sec.heading && (
                        <p className="text-xs text-[#6E6E73] truncate mt-0.5 max-w-xl">{sec.heading}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        className={btnIconCls}
                        disabled={idx === 0}
                        onClick={() => moveSection(idx, -1)}
                        title="Move up"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        className={btnIconCls}
                        disabled={idx === activePage.sections.length - 1}
                        onClick={() => moveSection(idx, 1)}
                        title="Move down"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        className={btnIconCls}
                        onClick={() =>
                          updatePage((p) => {
                            const s = p.sections.find((x) => x.id === sec.id);
                            if (s) s.visible = !s.visible;
                          })
                        }
                        title={sec.visible ? 'Hide section' : 'Show section'}
                      >
                        {sec.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        className={btnIconCls}
                        onClick={() =>
                          updatePage((p) => {
                            const cloned = structuredClone(sec);
                            cloned.id = uid('sec');
                            cloned.label = `${sec.label} (Copy)`;
                            p.sections.splice(idx + 1, 0, cloned);
                          })
                        }
                        title="Duplicate section"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingSectionId(sec.id)}
                        className="ml-1 inline-flex items-center gap-1 rounded-full bg-white border border-[#1D1D1F]/12 hover:bg-[#123B5D] hover:text-white px-3 py-1.5 text-xs font-semibold transition cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        className={btnIconCls}
                        onClick={() =>
                          updatePage((p) => {
                            p.sections = p.sections.filter((x) => x.id !== sec.id);
                          }, `Removed section ${sec.type}`)
                        }
                        title="Delete section"
                      >
                        <Trash2 className="w-4 h-4 text-[#DC2626]" />
                      </button>
                    </div>
                  </div>
                ))}
                {activePage.sections.length === 0 && (
                  <EmptyState
                    title="No section blocks yet"
                    description="Add a hero, services showcase, split media, FAQ, or contact block to compose this page."
                    action={
                      <button type="button" onClick={() => setShowAddBlock(true)} className={btnPrimaryCls}>
                        <Plus className="w-4 h-4" /> Add First Block
                      </button>
                    }
                  />
                )}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Section Editor Modal */}
      <ModalShell
        open={!!editingSection}
        title={`Edit Section: ${editingSection?.label || ''}`}
        subtitle={`Block type: ${editingSection?.type}`}
        size="xl"
        onClose={() => setEditingSectionId(null)}
        footer={
          <button type="button" onClick={() => setEditingSectionId(null)} className={btnPrimaryCls}>
            <Check className="w-4 h-4" /> Done Editing
          </button>
        }
      >
        {editingSection && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Internal Label</label>
                <input
                  className={inputCls}
                  value={editingSection.label}
                  onChange={(e) => updateSectionField({ label: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>Eyebrow Text</label>
                <input
                  className={inputCls}
                  value={editingSection.eyebrow || ''}
                  onChange={(e) => updateSectionField({ eyebrow: e.target.value })}
                />
              </div>
              <div className="md:col-span-2">
                <label className={labelCls}>Heading</label>
                <input
                  className={inputCls}
                  value={editingSection.heading || ''}
                  onChange={(e) => updateSectionField({ heading: e.target.value })}
                />
              </div>
              <div className="md:col-span-2">
                <label className={labelCls}>Subheading</label>
                <textarea
                  rows={2}
                  className={textareaCls}
                  value={editingSection.subheading || ''}
                  onChange={(e) => updateSectionField({ subheading: e.target.value })}
                />
              </div>
              <div className="md:col-span-2">
                <label className={labelCls}>Body Copy (supports multiple paragraphs)</label>
                <textarea
                  rows={4}
                  className={textareaCls}
                  value={editingSection.body || ''}
                  onChange={(e) => updateSectionField({ body: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>Primary CTA Text</label>
                <input
                  className={inputCls}
                  value={editingSection.primaryCtaText || ''}
                  onChange={(e) => updateSectionField({ primaryCtaText: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>Primary CTA Path</label>
                <input
                  className={`${inputCls} font-mono`}
                  value={editingSection.primaryCtaPath || ''}
                  onChange={(e) => updateSectionField({ primaryCtaPath: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>Secondary CTA Text</label>
                <input
                  className={inputCls}
                  value={editingSection.secondaryCtaText || ''}
                  onChange={(e) => updateSectionField({ secondaryCtaText: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>Secondary CTA Path</label>
                <input
                  className={`${inputCls} font-mono`}
                  value={editingSection.secondaryCtaPath || ''}
                  onChange={(e) => updateSectionField({ secondaryCtaPath: e.target.value })}
                />
              </div>
              <div className="md:col-span-2">
                <label className={labelCls}>Section Image URL</label>
                <div className="flex gap-2">
                  <input
                    className={`${inputCls} font-mono`}
                    value={editingSection.imageUrl || ''}
                    onChange={(e) => updateSectionField({ imageUrl: e.target.value })}
                    placeholder="https://... or select from Media Library"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMediaPicker(true)}
                    className={btnSecondaryCls}
                  >
                    <ImageIcon className="w-4 h-4" /> Pick
                  </button>
                </div>
              </div>
              <div>
                <label className={labelCls}>Background Color</label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    value={editingSection.backgroundColor || '#FFFFFF'}
                    onChange={(e) => updateSectionField({ backgroundColor: e.target.value })}
                    className="h-10 w-12 rounded-lg border border-[#1D1D1F]/15 cursor-pointer"
                  />
                  <input
                    className={`${inputCls} font-mono`}
                    value={editingSection.backgroundColor || ''}
                    onChange={(e) => updateSectionField({ backgroundColor: e.target.value })}
                    placeholder="#FFFFFF"
                  />
                </div>
              </div>
              <div>
                <label className={labelCls}>Text Color</label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    value={editingSection.textColor || '#1D1D1F'}
                    onChange={(e) => updateSectionField({ textColor: e.target.value })}
                    className="h-10 w-12 rounded-lg border border-[#1D1D1F]/15 cursor-pointer"
                  />
                  <input
                    className={`${inputCls} font-mono`}
                    value={editingSection.textColor || ''}
                    onChange={(e) => updateSectionField({ textColor: e.target.value })}
                    placeholder="#1D1D1F"
                  />
                </div>
              </div>
              <div>
                <label className={labelCls}>Alignment</label>
                <select
                  className={selectCls}
                  value={editingSection.alignment || 'left'}
                  onChange={(e) =>
                    updateSectionField({ alignment: e.target.value as PageSection['alignment'] })
                  }
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Vertical Padding</label>
                <select
                  className={selectCls}
                  value={editingSection.paddingY || 'lg'}
                  onChange={(e) =>
                    updateSectionField({ paddingY: e.target.value as PageSection['paddingY'] })
                  }
                >
                  <option value="sm">Compact</option>
                  <option value="md">Medium</option>
                  <option value="lg">Generous</option>
                  <option value="xl">Cinematic</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Animation</label>
                <select
                  className={selectCls}
                  value={editingSection.animation || 'fade'}
                  onChange={(e) =>
                    updateSectionField({ animation: e.target.value as PageSection['animation'] })
                  }
                >
                  <option value="none">None</option>
                  <option value="fade">Fade Reveal</option>
                  <option value="slide">Slide Up</option>
                  <option value="float">Gentle Float</option>
                </select>
              </div>
              <div className="flex items-center gap-5 pt-5">
                <label className="flex items-center gap-2 text-xs font-medium text-[#1D1D1F] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!editingSection.hideOnMobile}
                    onChange={(e) => updateSectionField({ hideOnMobile: e.target.checked })}
                  />
                  Hide on Mobile
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-[#1D1D1F] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!editingSection.hideOnDesktop}
                    onChange={(e) => updateSectionField({ hideOnDesktop: e.target.checked })}
                  />
                  Hide on Desktop
                </label>
              </div>
            </div>

            {/* Structured Items List */}
            <div className="border-t border-[#1D1D1F]/8 pt-5">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-bold text-[#1D1D1F]">
                  Block Items ({editingSection.items?.length || 0})
                </h4>
                <button
                  type="button"
                  onClick={() =>
                    updateSectionField({
                      items: [
                        ...(editingSection.items || []),
                        { id: uid('it'), title: 'New Item', description: 'Describe this item clearly.' },
                      ],
                    })
                  }
                  className={btnSecondaryCls}
                >
                  <Plus className="w-3.5 h-3.5" /> Add Item
                </button>
              </div>
              <div className="space-y-3">
                {(editingSection.items || []).map((item) => (
                  <div key={item.id} className="rounded-xl border border-[#1D1D1F]/10 bg-[#F5F5F7]/60 p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                    <div className="md:col-span-4">
                      <input
                        className={inputCls}
                        placeholder="Title"
                        value={item.title}
                        onChange={(e) => updateSectionItem(item.id, { title: e.target.value })}
                      />
                    </div>
                    <div className="md:col-span-3">
                      <input
                        className={inputCls}
                        placeholder="Meta / Label"
                        value={item.meta || ''}
                        onChange={(e) => updateSectionItem(item.id, { meta: e.target.value })}
                      />
                    </div>
                    <div className="md:col-span-4">
                      <input
                        className={inputCls}
                        placeholder="Description"
                        value={item.description || ''}
                        onChange={(e) => updateSectionItem(item.id, { description: e.target.value })}
                      />
                    </div>
                    <div className="md:col-span-1 flex justify-end pt-1">
                      <button
                        type="button"
                        className={btnIconCls}
                        onClick={() =>
                          updateSectionField({
                            items: (editingSection.items || []).filter((x) => x.id !== item.id),
                          })
                        }
                      >
                        <Trash2 className="w-4 h-4 text-[#DC2626]" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Media Picker Modal */}
      <ModalShell open={showMediaPicker} title="Choose from Media Library" size="xl" onClose={() => setShowMediaPicker(false)}>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
          {state.media.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                updateSectionField({ imageUrl: m.url, imageAlt: m.altText });
                setShowMediaPicker(false);
              }}
              className="group rounded-2xl border border-[#1D1D1F]/10 overflow-hidden bg-white text-left hover:border-[#007AFF] transition cursor-pointer"
            >
              <SafeImage src={m.url} alt={m.altText} className="w-full h-28 object-cover" />
              <div className="p-2.5">
                <p className="text-xs font-semibold text-[#1D1D1F] truncate">{m.title}</p>
                <p className="text-[11px] text-[#6E6E73]">{m.category}</p>
              </div>
            </button>
          ))}
        </div>
      </ModalShell>

      {/* Add Block Modal */}
      <ModalShell open={showAddBlock} title="Add Section Block" subtitle="Pick a modular Apple-inspired layout block" size="xl" onClose={() => setShowAddBlock(false)}>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {BLOCK_CATALOG.map((b) => (
            <button
              key={b.type}
              type="button"
              onClick={() => addBlock(b.type)}
              className="text-left rounded-2xl border border-[#1D1D1F]/10 bg-[#F5F5F7]/50 hover:bg-white hover:border-[#007AFF] p-4 transition cursor-pointer"
            >
              <div className="text-sm font-bold text-[#1D1D1F]">{b.label}</div>
              <div className="text-xs text-[#6E6E73] mt-1">{b.desc}</div>
            </button>
          ))}
        </div>
      </ModalShell>

      {/* New Page Modal */}
      <ModalShell
        open={showNewPage}
        title="Create New Page"
        size="md"
        onClose={() => setShowNewPage(false)}
        footer={
          <>
            <button type="button" onClick={() => setShowNewPage(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="button" onClick={handleCreatePage} className={btnPrimaryCls}>
              Create Page
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className={labelCls}>Page Title</label>
            <input
              className={inputCls}
              value={newPage.title}
              onChange={(e) =>
                setNewPage((prev) => ({
                  ...prev,
                  title: e.target.value,
                  slug: prev.slug || slugify(e.target.value),
                }))
              }
              placeholder="e.g., Security Assessment"
            />
          </div>
          <div>
            <label className={labelCls}>URL Slug</label>
            <input
              className={`${inputCls} font-mono`}
              value={newPage.slug}
              onChange={(e) => setNewPage((prev) => ({ ...prev, slug: slugify(e.target.value) }))}
              placeholder="security-assessment"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Template</label>
              <select
                className={selectCls}
                value={newPage.template}
                onChange={(e) => setNewPage((prev) => ({ ...prev, template: e.target.value as CmsPage['template'] }))}
              >
                <option value="landing">Landing</option>
                <option value="editorial">Editorial</option>
                <option value="legal">Legal</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Initial Status</label>
              <select
                className={selectCls}
                value={newPage.status}
                onChange={(e) => setNewPage((prev) => ({ ...prev, status: e.target.value as CmsPage['status'] }))}
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </div>
          </div>
        </div>
      </ModalShell>

      {/* Revisions Modal */}
      <ModalShell open={showRevisions} title="Page Revision History" size="lg" onClose={() => setShowRevisions(false)}>
        {activePage && activePage.revisions.length > 0 ? (
          <div className="space-y-3">
            {activePage.revisions.map((rev) => (
              <div key={rev.id} className="rounded-xl border border-[#1D1D1F]/10 p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-[#1D1D1F]">{rev.note}</div>
                  <div className="text-xs text-[#6E6E73] font-mono mt-0.5">
                    {new Date(rev.savedAt).toLocaleString('en-IN')} · {rev.sections.length} blocks · by {rev.savedBy}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    updatePage((p) => {
                      p.sections = structuredClone(rev.sections);
                    }, `Restored revision from ${rev.savedAt}`);
                    setShowRevisions(false);
                    setNotice({ type: 'success', text: 'Revision restored.' });
                  }}
                  className={btnSecondaryCls}
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Restore
                </button>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No revisions saved yet"
            description="Click Save Snapshot before making major layout changes so you can roll back in one click."
          />
        )}
      </ModalShell>

      <AdminConfirmModal
        open={!!confirmDeleteId}
        title="Delete Page"
        message="This permanently removes the page and its section blocks. This cannot be undone."
        confirmLabel="Delete Page"
        danger
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          mutateEnterpriseState(
            (draft) => {
              draft.pages = draft.pages.filter((p) => p.id !== confirmDeleteId);
            },
            { action: 'Delete Page', module: 'CMS Pages', target: confirmDeleteId || '', details: 'Deleted CMS page.' }
          );
          setSelectedPageId(state.pages.find((p) => p.id !== confirmDeleteId)?.id || '');
          setConfirmDeleteId(null);
        }}
      />
    </div>
  );
}

// =========================================================================
// 2. SERVICES MANAGER
// =========================================================================
export function ServicesManagerPanel({ state }: { state: EnterpriseStoreState }) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<CmsService | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const filtered = useMemo(
    () =>
      state.services.filter((s) =>
        `${s.title} ${s.category} ${s.slug}`.toLowerCase().includes(search.toLowerCase())
      ),
    [state.services, search]
  );

  const openNew = () => {
    setEditing({
      id: uid('srv'),
      slug: '',
      index: String(state.services.length + 1).padStart(2, '0'),
      title: '',
      shortTitle: '',
      category: 'Digital',
      headline: '',
      summary: '',
      overview: '',
      heroImage: state.media[0]?.url || '',
      accentColor: '#007AFF',
      surfaceBg: '#F5F5F7',
      benefits: [''],
      subServices: [{ title: '', detail: '' }],
      useCases: [''],
      technologies: [''],
      processSteps: [{ step: '01', title: 'Discovery', detail: 'Assess scope and technical requirements.' }],
      faqs: [{ q: '', a: '' }],
      sacCode: '998314',
      featuredOnHome: false,
      published: true,
      seo: { metaTitle: '', metaDescription: '' },
    });
  };

  const saveService = () => {
    if (!editing || !editing.title.trim()) {
      setNotice({ type: 'error', text: 'Service title is required.' });
      return;
    }
    const clean: CmsService = {
      ...editing,
      slug: slugify(editing.slug || editing.title),
      shortTitle: editing.shortTitle.trim() || editing.title.trim(),
      benefits: editing.benefits.filter(Boolean),
      useCases: editing.useCases.filter(Boolean),
      technologies: editing.technologies.filter(Boolean),
      subServices: editing.subServices.filter((x) => x.title.trim()),
      faqs: editing.faqs.filter((x) => x.q.trim()),
      seo: {
        metaTitle: editing.seo.metaTitle || `${editing.title} — codiCature`,
        metaDescription: editing.seo.metaDescription || editing.summary,
      },
    };
    mutateEnterpriseState(
      (draft) => {
        const idx = draft.services.findIndex((s) => s.id === clean.id);
        if (idx >= 0) draft.services[idx] = clean;
        else draft.services.push(clean);
      },
      { action: 'Save Service', module: 'CMS Services', target: clean.title, details: `/${clean.slug}` }
    );
    setEditing(null);
    setNotice({ type: 'success', text: `Saved "${clean.title}".` });
  };

  return (
    <div>
      <SectionHeader
        title="Services Manager"
        description={`Manage all ${state.services.length} dynamic service pages, pricing notes, SAC codes, and homepage visibility.`}
        actions={
          <button type="button" onClick={openNew} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" /> Add Service
          </button>
        }
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      <div className={`${cardCls} p-4 mb-5`}>
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-[#6E6E73] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            className={`${inputCls} pl-10`}
            placeholder="Search services..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className={`${cardCls} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase tracking-[0.06em]">
            <tr>
              <th className="text-left px-5 py-3">Service</th>
              <th className="text-left px-4 py-3">Category</th>
              <th className="text-left px-4 py-3">SAC</th>
              <th className="text-left px-4 py-3">Homepage</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-right px-5 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D1D1F]/6">
            {filtered.map((srv) => (
              <tr key={srv.id} className="hover:bg-[#F5F5F7]/40">
                <td className="px-5 py-3.5">
                  <div className="font-semibold text-[#1D1D1F]">{srv.title}</div>
                  <div className="text-xs font-mono text-[#6E6E73]">/services/{srv.slug}</div>
                </td>
                <td className="px-4 py-3.5 text-[#6E6E73]">{srv.category}</td>
                <td className="px-4 py-3.5 font-mono text-xs text-[#6E6E73]">{srv.sacCode}</td>
                <td className="px-4 py-3.5">
                  <span className={srv.featuredOnHome ? 'text-xs font-semibold text-[#123B5D]' : 'text-xs text-[#6E6E73]'}>
                    {srv.featuredOnHome ? 'Featured' : 'Standard'}
                  </span>
                </td>
                <td className="px-4 py-3.5">
                  <StatusText status={srv.published ? 'Published' : 'Draft'} />
                </td>
                <td className="px-5 py-3.5 text-right whitespace-nowrap">
                  <button type="button" onClick={() => setEditing(structuredClone(srv))} className={btnIconCls}>
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => setDeleteId(srv.id)} className={btnIconCls}>
                    <Trash2 className="w-4 h-4 text-[#DC2626]" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ModalShell
        open={!!editing}
        title={editing?.title ? `Edit Service: ${editing.title}` : 'New Service'}
        size="xl"
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="button" onClick={saveService} className={btnPrimaryCls}>
              Save Service
            </button>
          </>
        }
      >
        {editing && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Title</label>
              <input className={inputCls} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Slug</label>
              <input
                className={`${inputCls} font-mono`}
                value={editing.slug}
                onChange={(e) => setEditing({ ...editing, slug: slugify(e.target.value) })}
                placeholder="auto-generated from title"
              />
            </div>
            <div>
              <label className={labelCls}>Category</label>
              <select
                className={selectCls}
                value={editing.category}
                onChange={(e) => setEditing({ ...editing, category: e.target.value as CmsService['category'] })}
              >
                <option value="Digital">Digital</option>
                <option value="Cloud & Hosting">Cloud & Hosting</option>
                <option value="Infrastructure & Security">Infrastructure & Security</option>
                <option value="Managed IT & AI">Managed IT & AI</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>SAC Code (GST)</label>
              <input className={`${inputCls} font-mono`} value={editing.sacCode} onChange={(e) => setEditing({ ...editing, sacCode: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <label className={labelCls}>Hero Headline</label>
              <input className={inputCls} value={editing.headline} onChange={(e) => setEditing({ ...editing, headline: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <label className={labelCls}>Short Summary</label>
              <textarea rows={2} className={textareaCls} value={editing.summary} onChange={(e) => setEditing({ ...editing, summary: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <label className={labelCls}>Detailed Overview</label>
              <textarea rows={3} className={textareaCls} value={editing.overview} onChange={(e) => setEditing({ ...editing, overview: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Hero Image URL</label>
              <input className={`${inputCls} font-mono`} value={editing.heroImage} onChange={(e) => setEditing({ ...editing, heroImage: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Accent Color</label>
              <div className="flex gap-2">
                <input type="color" value={editing.accentColor} onChange={(e) => setEditing({ ...editing, accentColor: e.target.value })} className="h-10 w-12 rounded-lg border border-[#1D1D1F]/15" />
                <input className={`${inputCls} font-mono`} value={editing.accentColor} onChange={(e) => setEditing({ ...editing, accentColor: e.target.value })} />
              </div>
            </div>
            <div>
              <label className={labelCls}>Benefits (one per line)</label>
              <textarea
                rows={4}
                className={textareaCls}
                value={editing.benefits.join('\n')}
                onChange={(e) => setEditing({ ...editing, benefits: e.target.value.split('\n') })}
              />
            </div>
            <div>
              <label className={labelCls}>Technologies (one per line)</label>
              <textarea
                rows={4}
                className={textareaCls}
                value={editing.technologies.join('\n')}
                onChange={(e) => setEditing({ ...editing, technologies: e.target.value.split('\n') })}
              />
            </div>
            <div className="md:col-span-2 flex flex-wrap gap-6 pt-2">
              <label className="flex items-center gap-2 text-sm font-medium text-[#1D1D1F] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.published}
                  onChange={(e) => setEditing({ ...editing, published: e.target.checked })}
                />
                Published on website
              </label>
              <label className="flex items-center gap-2 text-sm font-medium text-[#1D1D1F] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.featuredOnHome}
                  onChange={(e) => setEditing({ ...editing, featuredOnHome: e.target.checked })}
                />
                Featured on Homepage showcase
              </label>
            </div>
          </div>
        )}
      </ModalShell>

      <AdminConfirmModal
        open={!!deleteId}
        title="Delete Service"
        message="Remove this service from the public website catalog?"
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          mutateEnterpriseState(
            (draft) => {
              draft.services = draft.services.filter((s) => s.id !== deleteId);
            },
            { action: 'Delete Service', module: 'CMS Services', target: deleteId || '', details: 'Removed service.' }
          );
          setDeleteId(null);
        }}
      />
    </div>
  );
}

// =========================================================================
// 3. SOLUTIONS, TECHNOLOGIES, PORTFOLIO & BLOG
// =========================================================================
export function CmsContentPanel({ state }: { state: EnterpriseStoreState }) {
  const [tab, setTab] = useState<'solutions' | 'technologies' | 'portfolio' | 'blog'>('solutions');
  const [editSol, setEditSol] = useState<SolutionItem | null>(null);
  const [editTech, setEditTech] = useState<TechnologyItem | null>(null);
  const [editProj, setEditProj] = useState<PortfolioProject | null>(null);
  const [editPost, setEditPost] = useState<BlogPost | null>(null);

  return (
    <div>
      <SectionHeader
        title="Solutions, Tech, Portfolio & Insights"
        description="Official partner claims and public client case studies remain disabled unless explicitly verified."
      />
      <div className="flex flex-wrap gap-2 mb-5">
        {(['solutions', 'technologies', 'portfolio', 'blog'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-full text-sm font-semibold capitalize transition cursor-pointer ${
              tab === t
                ? 'bg-[#123B5D] text-white'
                : 'bg-white border border-[#1D1D1F]/12 text-[#1D1D1F] hover:bg-[#F5F5F7]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'solutions' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                setEditSol({
                  id: uid('sol'),
                  slug: '',
                  title: '',
                  audience: '',
                  summary: '',
                  outcomes: [],
                  relatedServiceSlugs: [],
                  accentColor: '#007AFF',
                  surfaceBg: '#F5F5F7',
                  published: true,
                })
              }
              className={btnPrimaryCls}
            >
              <Plus className="w-4 h-4" /> Add Solution
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {state.solutions.map((sol) => (
              <div key={sol.id} className={`${cardCls} p-5 flex flex-col justify-between gap-3`}>
                <div>
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-[#1D1D1F]">{sol.title}</h4>
                    <StatusText status={sol.published ? 'Published' : 'Draft'} />
                  </div>
                  <p className="text-xs font-medium text-[#007AFF] mt-1">{sol.audience}</p>
                  <p className="text-sm text-[#6E6E73] mt-2">{sol.summary}</p>
                </div>
                <div className="flex justify-end gap-1">
                  <button type="button" onClick={() => setEditSol(structuredClone(sol))} className={btnIconCls}>
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutateEnterpriseState((d) => {
                        d.solutions = d.solutions.filter((x) => x.id !== sol.id);
                      })
                    }
                    className={btnIconCls}
                  >
                    <Trash2 className="w-4 h-4 text-[#DC2626]" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'technologies' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                setEditTech({
                  id: uid('tech'),
                  name: '',
                  category: 'Cloud',
                  description: '',
                  website: '',
                  officialPartnerVerified: false,
                  order: state.technologies.length + 1,
                })
              }
              className={btnPrimaryCls}
            >
              <Plus className="w-4 h-4" /> Add Technology
            </button>
          </div>
          <div className={`${cardCls} overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
                <tr>
                  <th className="text-left px-5 py-3">Platform</th>
                  <th className="text-left px-4 py-3">Category</th>
                  <th className="text-left px-4 py-3">Partner Badge</th>
                  <th className="text-right px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D1D1F]/6">
                {state.technologies.map((tech) => (
                  <tr key={tech.id}>
                    <td className="px-5 py-3 font-semibold text-[#1D1D1F]">{tech.name}</td>
                    <td className="px-4 py-3 text-[#6E6E73]">{tech.category}</td>
                    <td className="px-4 py-3 text-xs">
                      {tech.officialPartnerVerified ? (
                        <span className="font-semibold text-[#15803D]">Verified Partner</span>
                      ) : (
                        <span className="text-[#6E6E73]">Platform we work with</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button type="button" onClick={() => setEditTech(structuredClone(tech))} className={btnIconCls}>
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          mutateEnterpriseState((d) => {
                            d.technologies = d.technologies.filter((x) => x.id !== tech.id);
                          })
                        }
                        className={btnIconCls}
                      >
                        <Trash2 className="w-4 h-4 text-[#DC2626]" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'portfolio' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                setEditProj({
                  id: uid('work'),
                  slug: '',
                  title: '',
                  category: 'Digital Transformation',
                  industry: '',
                  summary: '',
                  challenge: '',
                  solution: '',
                  deliverables: [],
                  technologies: [],
                  imageUrl: state.media[0]?.url || '',
                  approvedForPublic: false,
                  clientDisplayName: 'Confidential Client',
                  published: false,
                  featured: false,
                })
              }
              className={btnPrimaryCls}
            >
              <Plus className="w-4 h-4" /> Add Case Study
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {state.portfolio.map((p) => (
              <div key={p.id} className={`${cardCls} p-5 space-y-3`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="font-bold text-[#1D1D1F]">{p.title}</h4>
                    <p className="text-xs text-[#6E6E73]">{p.category} · {p.industry}</p>
                  </div>
                  <StatusText status={p.published && p.approvedForPublic ? 'Published' : 'Draft'} />
                </div>
                <p className="text-sm text-[#6E6E73]">{p.summary}</p>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-[#6E6E73]">
                    {p.approvedForPublic ? 'Approved for public display' : 'Internal / approval pending'}
                  </span>
                  <div className="flex gap-1">
                    <button type="button" onClick={() => setEditProj(structuredClone(p))} className={btnIconCls}>
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        mutateEnterpriseState((d) => {
                          d.portfolio = d.portfolio.filter((x) => x.id !== p.id);
                        })
                      }
                      className={btnIconCls}
                    >
                      <Trash2 className="w-4 h-4 text-[#DC2626]" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'blog' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                setEditPost({
                  id: uid('post'),
                  slug: '',
                  title: '',
                  category: 'Cloud & Infrastructure',
                  excerpt: '',
                  content: '',
                  coverImage: state.media[0]?.url || '',
                  author: 'codiCature Editorial',
                  publishedAt: todayISO(),
                  status: 'draft',
                  readTime: '4 min read',
                  seo: { metaTitle: '', metaDescription: '' },
                })
              }
              className={btnPrimaryCls}
            >
              <Plus className="w-4 h-4" /> Write Article
            </button>
          </div>
          <div className={`${cardCls} overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
                <tr>
                  <th className="text-left px-5 py-3">Article</th>
                  <th className="text-left px-4 py-3">Category</th>
                  <th className="text-left px-4 py-3">Date</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-right px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D1D1F]/6">
                {state.blogPosts.map((post) => (
                  <tr key={post.id}>
                    <td className="px-5 py-3.5 font-semibold text-[#1D1D1F]">{post.title}</td>
                    <td className="px-4 py-3.5 text-[#6E6E73]">{post.category}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-[#6E6E73]">{post.publishedAt}</td>
                    <td className="px-4 py-3.5">
                      <StatusText status={post.status === 'published' ? 'Published' : 'Draft'} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button type="button" onClick={() => setEditPost(structuredClone(post))} className={btnIconCls}>
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          mutateEnterpriseState((d) => {
                            d.blogPosts = d.blogPosts.filter((x) => x.id !== post.id);
                          })
                        }
                        className={btnIconCls}
                      >
                        <Trash2 className="w-4 h-4 text-[#DC2626]" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modals */}
      <ModalShell
        open={!!editSol}
        title="Edit Solution"
        onClose={() => setEditSol(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditSol(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!editSol || !editSol.title.trim()) return;
                const clean = { ...editSol, slug: slugify(editSol.slug || editSol.title) };
                mutateEnterpriseState((d) => {
                  const idx = d.solutions.findIndex((x) => x.id === clean.id);
                  if (idx >= 0) d.solutions[idx] = clean;
                  else d.solutions.push(clean);
                });
                setEditSol(null);
              }}
              className={btnPrimaryCls}
            >
              Save Solution
            </button>
          </>
        }
      >
        {editSol && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div><label className={labelCls}>Title</label><input className={inputCls} value={editSol.title} onChange={(e) => setEditSol({ ...editSol, title: e.target.value })} /></div>
              <div><label className={labelCls}>Target Audience</label><input className={inputCls} value={editSol.audience} onChange={(e) => setEditSol({ ...editSol, audience: e.target.value })} /></div>
            </div>
            <div><label className={labelCls}>Summary</label><textarea rows={3} className={textareaCls} value={editSol.summary} onChange={(e) => setEditSol({ ...editSol, summary: e.target.value })} /></div>
            <div><label className={labelCls}>Key Outcomes (one per line)</label><textarea rows={3} className={textareaCls} value={editSol.outcomes.join('\n')} onChange={(e) => setEditSol({ ...editSol, outcomes: e.target.value.split('\n').filter(Boolean) })} /></div>
            <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" checked={editSol.published} onChange={(e) => setEditSol({ ...editSol, published: e.target.checked })} /> Published</label>
          </div>
        )}
      </ModalShell>

      <ModalShell
        open={!!editTech}
        title="Edit Technology"
        size="md"
        onClose={() => setEditTech(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditTech(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!editTech || !editTech.name.trim()) return;
                mutateEnterpriseState((d) => {
                  const idx = d.technologies.findIndex((x) => x.id === editTech.id);
                  if (idx >= 0) d.technologies[idx] = editTech;
                  else d.technologies.push(editTech);
                });
                setEditTech(null);
              }}
              className={btnPrimaryCls}
            >
              Save
            </button>
          </>
        }
      >
        {editTech && (
          <div className="space-y-4">
            <div><label className={labelCls}>Name</label><input className={inputCls} value={editTech.name} onChange={(e) => setEditTech({ ...editTech, name: e.target.value })} /></div>
            <div>
              <label className={labelCls}>Category</label>
              <select className={selectCls} value={editTech.category} onChange={(e) => setEditTech({ ...editTech, category: e.target.value as TechnologyItem['category'] })}>
                <option value="Cloud">Cloud</option>
                <option value="Productivity">Productivity</option>
                <option value="Hosting">Hosting</option>
                <option value="Networking">Networking</option>
                <option value="Infrastructure">Infrastructure</option>
                <option value="Web & Containers">Web & Containers</option>
              </select>
            </div>
            <div><label className={labelCls}>Description</label><textarea rows={2} className={textareaCls} value={editTech.description} onChange={(e) => setEditTech({ ...editTech, description: e.target.value })} /></div>
            <div><label className={labelCls}>Website</label><input className={inputCls} value={editTech.website} onChange={(e) => setEditTech({ ...editTech, website: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm text-[#1D1D1F] cursor-pointer">
              <input type="checkbox" checked={editTech.officialPartnerVerified} onChange={(e) => setEditTech({ ...editTech, officialPartnerVerified: e.target.checked })} />
              Verified official partner (enable ONLY with active written authorization)
            </label>
          </div>
        )}
      </ModalShell>

      <ModalShell
        open={!!editProj}
        title="Edit Portfolio Case Study"
        size="xl"
        onClose={() => setEditProj(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditProj(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!editProj || !editProj.title.trim()) return;
                const clean = { ...editProj, slug: slugify(editProj.slug || editProj.title) };
                mutateEnterpriseState((d) => {
                  const idx = d.portfolio.findIndex((x) => x.id === clean.id);
                  if (idx >= 0) d.portfolio[idx] = clean;
                  else d.portfolio.push(clean);
                });
                setEditProj(null);
              }}
              className={btnPrimaryCls}
            >
              Save Case Study
            </button>
          </>
        }
      >
        {editProj && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><label className={labelCls}>Title</label><input className={inputCls} value={editProj.title} onChange={(e) => setEditProj({ ...editProj, title: e.target.value })} /></div>
            <div><label className={labelCls}>Client Display Name</label><input className={inputCls} value={editProj.clientDisplayName} onChange={(e) => setEditProj({ ...editProj, clientDisplayName: e.target.value })} /></div>
            <div><label className={labelCls}>Category</label><input className={inputCls} value={editProj.category} onChange={(e) => setEditProj({ ...editProj, category: e.target.value })} /></div>
            <div><label className={labelCls}>Industry</label><input className={inputCls} value={editProj.industry} onChange={(e) => setEditProj({ ...editProj, industry: e.target.value })} /></div>
            <div className="md:col-span-2"><label className={labelCls}>Summary</label><textarea rows={2} className={textareaCls} value={editProj.summary} onChange={(e) => setEditProj({ ...editProj, summary: e.target.value })} /></div>
            <div><label className={labelCls}>Challenge</label><textarea rows={3} className={textareaCls} value={editProj.challenge} onChange={(e) => setEditProj({ ...editProj, challenge: e.target.value })} /></div>
            <div><label className={labelCls}>Solution</label><textarea rows={3} className={textareaCls} value={editProj.solution} onChange={(e) => setEditProj({ ...editProj, solution: e.target.value })} /></div>
            <div className="md:col-span-2 flex flex-wrap gap-6">
              <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" checked={editProj.approvedForPublic} onChange={(e) => setEditProj({ ...editProj, approvedForPublic: e.target.checked })} /> Client approved for public website</label>
              <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" checked={editProj.published} onChange={(e) => setEditProj({ ...editProj, published: e.target.checked })} /> Published</label>
              <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" checked={editProj.featured} onChange={(e) => setEditProj({ ...editProj, featured: e.target.checked })} /> Featured on Home</label>
            </div>
          </div>
        )}
      </ModalShell>

      <ModalShell
        open={!!editPost}
        title="Edit Insight Article"
        size="xl"
        onClose={() => setEditPost(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditPost(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!editPost || !editPost.title.trim()) return;
                const clean = {
                  ...editPost,
                  slug: slugify(editPost.slug || editPost.title),
                  seo: { metaTitle: editPost.seo.metaTitle || editPost.title, metaDescription: editPost.seo.metaDescription || editPost.excerpt },
                };
                mutateEnterpriseState((d) => {
                  const idx = d.blogPosts.findIndex((x) => x.id === clean.id);
                  if (idx >= 0) d.blogPosts[idx] = clean;
                  else d.blogPosts.push(clean);
                });
                setEditPost(null);
              }}
              className={btnPrimaryCls}
            >
              Save Article
            </button>
          </>
        }
      >
        {editPost && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2"><label className={labelCls}>Title</label><input className={inputCls} value={editPost.title} onChange={(e) => setEditPost({ ...editPost, title: e.target.value })} /></div>
            <div><label className={labelCls}>Category</label><input className={inputCls} value={editPost.category} onChange={(e) => setEditPost({ ...editPost, category: e.target.value })} /></div>
            <div>
              <label className={labelCls}>Status</label>
              <select className={selectCls} value={editPost.status} onChange={(e) => setEditPost({ ...editPost, status: e.target.value as BlogPost['status'] })}>
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </div>
            <div><label className={labelCls}>Author</label><input className={inputCls} value={editPost.author} onChange={(e) => setEditPost({ ...editPost, author: e.target.value })} /></div>
            <div><label className={labelCls}>Publish Date</label><input type="date" className={inputCls} value={editPost.publishedAt} onChange={(e) => setEditPost({ ...editPost, publishedAt: e.target.value })} /></div>
            <div className="md:col-span-2"><label className={labelCls}>Excerpt</label><textarea rows={2} className={textareaCls} value={editPost.excerpt} onChange={(e) => setEditPost({ ...editPost, excerpt: e.target.value })} /></div>
            <div className="md:col-span-2"><label className={labelCls}>Article Body</label><textarea rows={6} className={textareaCls} value={editPost.content} onChange={(e) => setEditPost({ ...editPost, content: e.target.value })} /></div>
          </div>
        )}
      </ModalShell>
    </div>
  );
}

// =========================================================================
// 4. MEDIA LIBRARY
// =========================================================================
export function MediaLibraryPanel({ state }: { state: EnterpriseStoreState }) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('All');
  const [showAdd, setShowAdd] = useState(false);
  const [draft, setDraft] = useState({ title: '', url: '', altText: '', caption: '', category: 'Services' as MediaItem['category'] });
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const items = state.media.filter(
    (m) =>
      (catFilter === 'All' || m.category === catFilter) &&
      `${m.title} ${m.altText} ${m.category}`.toLowerCase().includes(search.toLowerCase())
  );

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      setNotice({ type: 'error', text: 'Preview upload limit is 2.5 MB. Host larger files in /uploads/ on Hostinger.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      mutateEnterpriseState(
        (d) => {
          d.media.unshift({
            id: uid('med'),
            title: file.name.replace(/\.[^.]+$/, ''),
            category: 'Services',
            mimeType: file.type || 'image/jpeg',
            url: String(reader.result || ''),
            altText: file.name,
            caption: 'Uploaded via Media Manager (store on /uploads/ for production)',
            sizeLabel: `${Math.round(file.size / 1024)} KB`,
            uploadedAt: todayISO(),
            usedIn: [],
          });
        },
        { action: 'Upload Media', module: 'Media', target: file.name, details: 'Added image asset.' }
      );
      setNotice({ type: 'success', text: `Uploaded "${file.name}".` });
    };
    reader.readAsDataURL(file);
  };

  const handleAddUrl = () => {
    if (!draft.title.trim() || !isSafeUrl(draft.url)) {
      setNotice({ type: 'error', text: 'Provide a valid title and safe http(s) URL.' });
      return;
    }
    mutateEnterpriseState(
      (d) => {
        d.media.unshift({
          id: uid('med'),
          title: draft.title.trim(),
          category: draft.category,
          mimeType: 'image/jpeg',
          url: draft.url.trim(),
          altText: draft.altText.trim() || draft.title.trim(),
          caption: draft.caption.trim(),
          sizeLabel: 'External URL',
          uploadedAt: todayISO(),
          usedIn: [],
        });
      },
      { action: 'Add Media URL', module: 'Media', target: draft.title, details: 'Linked external asset.' }
    );
    setDraft({ title: '', url: '', altText: '', caption: '', category: 'Services' });
    setShowAdd(false);
    setNotice({ type: 'success', text: 'Media item added.' });
  };

  return (
    <div>
      <SectionHeader
        title="Media Library"
        description="Manage studio visuals, alt text, captions, and asset usage across pages and services."
        actions={
          <>
            <label className={btnSecondaryCls}>
              <Upload className="w-4 h-4" /> Upload Image
              <input type="file" accept="image/*" className="hidden" onChange={handleFile} />
            </label>
            <button type="button" onClick={() => setShowAdd(true)} className={btnPrimaryCls}>
              <Plus className="w-4 h-4" /> Add by URL
            </button>
          </>
        }
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      <div className={`${cardCls} p-4 mb-5 flex flex-wrap items-center gap-3`}>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#6E6E73] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input className={`${inputCls} pl-10`} placeholder="Search media..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className={`${selectCls} w-auto`} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
          <option value="All">All Categories</option>
          <option value="Hero">Hero</option>
          <option value="Services">Services</option>
          <option value="Portfolio">Portfolio</option>
          <option value="Studio">Studio</option>
          <option value="Documents">Documents</option>
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {items.map((m) => (
          <div key={m.id} className={`${cardCls} overflow-hidden flex flex-col`}>
            <SafeImage src={m.url} alt={m.altText} className="w-full h-40 object-cover bg-[#F5F5F7]" />
            <div className="p-4 flex-1 flex flex-col justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[#1D1D1F] truncate">{m.title}</h4>
                <p className="text-xs text-[#6E6E73]">{m.category} · {m.sizeLabel}</p>
                <p className="text-[11px] text-[#6E6E73] truncate mt-1">Alt: {m.altText}</p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#1D1D1F]/6">
                <span className="text-[11px] text-[#6E6E73]">
                  {m.usedIn.length > 0 ? `Used in ${m.usedIn.length}` : 'Unused'}
                </span>
                <button
                  type="button"
                  disabled={m.usedIn.length > 0}
                  onClick={() =>
                    mutateEnterpriseState((d) => {
                      d.media = d.media.filter((x) => x.id !== m.id);
                    })
                  }
                  className={`${btnIconCls} disabled:opacity-30`}
                  title={m.usedIn.length > 0 ? 'In use — remove references first' : 'Delete media'}
                >
                  <Trash2 className="w-4 h-4 text-[#DC2626]" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <ModalShell
        open={showAdd}
        title="Add Media Asset URL"
        size="md"
        onClose={() => setShowAdd(false)}
        footer={
          <>
            <button type="button" onClick={() => setShowAdd(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="button" onClick={handleAddUrl} className={btnPrimaryCls}>Add Asset</button>
          </>
        }
      >
        <div className="space-y-4">
          <div><label className={labelCls}>Title</label><input className={inputCls} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></div>
          <div><label className={labelCls}>Image URL (https://)</label><input className={`${inputCls} font-mono`} value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} /></div>
          <div><label className={labelCls}>Alt Text</label><input className={inputCls} value={draft.altText} onChange={(e) => setDraft({ ...draft, altText: e.target.value })} /></div>
          <div>
            <label className={labelCls}>Category</label>
            <select className={selectCls} value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as MediaItem['category'] })}>
              <option value="Hero">Hero</option>
              <option value="Services">Services</option>
              <option value="Portfolio">Portfolio</option>
              <option value="Studio">Studio</option>
            </select>
          </div>
        </div>
      </ModalShell>
    </div>
  );
}

// =========================================================================
// 5. NAVIGATION & FOOTER BUILDER
// =========================================================================
export function NavigationBuilderPanel({ state }: { state: EnterpriseStoreState }) {
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const moveNav = (idx: number, delta: number) => {
    mutateEnterpriseState((d) => {
      const sorted = [...d.navigation].sort((a, b) => a.order - b.order);
      const target = idx + delta;
      if (target < 0 || target >= sorted.length) return;
      const [item] = sorted.splice(idx, 1);
      sorted.splice(target, 0, item);
      d.navigation = sorted.map((n, i) => ({ ...n, order: i + 1 }));
    });
  };

  const sortedNav = [...state.navigation].sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Navigation & Footer Builder"
        description="Updates apply instantly to the public website header and footer. Admin routes are never added here."
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      {/* Header Navigation */}
      <div className={`${cardCls} p-5`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-[#1D1D1F]">Top Navigation Menu</h3>
          <button
            type="button"
            onClick={() =>
              mutateEnterpriseState((d) => {
                d.navigation.push({
                  id: uid('nav'),
                  label: 'New Link',
                  path: '/about',
                  order: d.navigation.length + 1,
                  visible: true,
                });
              })
            }
            className={btnPrimaryCls}
          >
            <Plus className="w-4 h-4" /> Add Menu Item
          </button>
        </div>
        <div className="space-y-2.5">
          {sortedNav.map((item: NavItem, idx) => (
            <div key={item.id} className="rounded-xl border border-[#1D1D1F]/10 bg-[#F5F5F7]/50 p-3 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-3">
                <input
                  className={inputCls}
                  value={item.label}
                  onChange={(e) =>
                    mutateEnterpriseState((d) => {
                      const n = d.navigation.find((x) => x.id === item.id);
                      if (n) n.label = e.target.value;
                    })
                  }
                />
              </div>
              <div className="md:col-span-4">
                <input
                  className={`${inputCls} font-mono`}
                  value={item.path}
                  onChange={(e) =>
                    mutateEnterpriseState((d) => {
                      const n = d.navigation.find((x) => x.id === item.id);
                      if (n) n.path = e.target.value;
                    })
                  }
                />
              </div>
              <div className="md:col-span-2">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!item.visible}
                    onChange={(e) =>
                      mutateEnterpriseState((d) => {
                        const n = d.navigation.find((x) => x.id === item.id);
                        if (n) n.visible = e.target.checked;
                      })
                    }
                  />
                  Visible
                </label>
              </div>
              <div className="md:col-span-3 flex justify-end gap-1">
                <button type="button" className={btnIconCls} disabled={idx === 0} onClick={() => moveNav(idx, -1)}>
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button type="button" className={btnIconCls} disabled={idx === sortedNav.length - 1} onClick={() => moveNav(idx, 1)}>
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  className={btnIconCls}
                  onClick={() =>
                    mutateEnterpriseState((d) => {
                      d.navigation = d.navigation.filter((x) => x.id !== item.id);
                    })
                  }
                >
                  <Trash2 className="w-4 h-4 text-[#DC2626]" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Footer Columns */}
      <div className={`${cardCls} p-5`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-[#1D1D1F]">Footer Columns</h3>
          <button
            type="button"
            onClick={() => {
              mutateEnterpriseState((d) => {
                d.footerColumns.push({ id: uid('fc'), heading: 'New Column', links: [{ label: 'Contact', path: '/contact' }] });
              });
              setNotice({ type: 'success', text: 'Footer column added.' });
            }}
            className={btnSecondaryCls}
          >
            <Plus className="w-4 h-4" /> Add Column
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {state.footerColumns.map((col: FooterColumn) => (
            <div key={col.id} className="rounded-2xl border border-[#1D1D1F]/10 bg-[#F5F5F7]/40 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <input
                  className={`${inputCls} font-semibold`}
                  value={col.heading}
                  onChange={(e) =>
                    mutateEnterpriseState((d) => {
                      const c = d.footerColumns.find((x) => x.id === col.id);
                      if (c) c.heading = e.target.value;
                    })
                  }
                />
                <button
                  type="button"
                  className={btnIconCls}
                  onClick={() =>
                    mutateEnterpriseState((d) => {
                      d.footerColumns = d.footerColumns.filter((x) => x.id !== col.id);
                    })
                  }
                >
                  <Trash2 className="w-4 h-4 text-[#DC2626]" />
                </button>
              </div>
              {col.links.map((lk, li) => (
                <div key={li} className="flex gap-1.5 items-center">
                  <input
                    className={`${inputCls} py-1.5 text-xs`}
                    value={lk.label}
                    onChange={(e) =>
                      mutateEnterpriseState((d) => {
                        const c = d.footerColumns.find((x) => x.id === col.id);
                        if (c && c.links[li]) c.links[li].label = e.target.value;
                      })
                    }
                  />
                  <input
                    className={`${inputCls} py-1.5 text-xs font-mono`}
                    value={lk.path}
                    onChange={(e) =>
                      mutateEnterpriseState((d) => {
                        const c = d.footerColumns.find((x) => x.id === col.id);
                        if (c && c.links[li]) c.links[li].path = e.target.value;
                      })
                    }
                  />
                  <button
                    type="button"
                    className={btnIconCls}
                    onClick={() =>
                      mutateEnterpriseState((d) => {
                        const c = d.footerColumns.find((x) => x.id === col.id);
                        if (c) c.links.splice(li, 1);
                      })
                    }
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="text-xs font-semibold text-[#007AFF] hover:underline cursor-pointer"
                onClick={() =>
                  mutateEnterpriseState((d) => {
                    const c = d.footerColumns.find((x) => x.id === col.id);
                    if (c) c.links.push({ label: 'Link', path: '/services' });
                  })
                }
              >
                + Add Link
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 6. THEME & BRAND CUSTOMIZER
// =========================================================================
export function ThemeCustomizerPanel({ state }: { state: EnterpriseStoreState }) {
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const t = state.theme;

  const setToken = <K extends keyof typeof t>(key: K, value: (typeof t)[K]) => {
    mutateEnterpriseState((d) => {
      d.theme[key] = value;
    });
  };

  const swatches: { key: keyof typeof t; label: string }[] = [
    { key: 'primaryBg', label: 'Primary Background' },
    { key: 'secondaryBg', label: 'Secondary Background' },
    { key: 'primaryText', label: 'Primary Text' },
    { key: 'brandNavy', label: 'Brand Navy' },
    { key: 'brandYellow', label: 'Brand Yellow' },
    { key: 'electricBlue', label: 'Electric Blue' },
    { key: 'vibrantPurple', label: 'Vibrant Purple' },
    { key: 'freshGreen', label: 'Fresh Green' },
  ];

  return (
    <div>
      <SectionHeader
        title="Theme & Brand Customizer"
        description="Every color, font, corner radius, and animation setting updates the public website live."
        actions={
          <button
            type="button"
            onClick={() => {
              mutateEnterpriseState(
                (d) => {
                  d.theme = structuredClone(DEFAULT_THEME);
                },
                { action: 'Reset Theme', module: 'Theme', target: 'Design Tokens', details: 'Restored Apple-inspired default palette.' }
              );
              setNotice({ type: 'success', text: 'Default theme tokens restored.' });
            }}
            className={btnSecondaryCls}
          >
            <RotateCcw className="w-4 h-4" /> Reset Defaults
          </button>
        }
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className={`${cardCls} p-5 lg:col-span-7`}>
          <h3 className="text-base font-bold text-[#1D1D1F] mb-4">Configurable Color Tokens</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {swatches.map(({ key, label }) => (
              <div key={key} className="rounded-xl border border-[#1D1D1F]/10 p-3 flex items-center gap-3">
                <input
                  type="color"
                  value={String(t[key])}
                  onChange={(e) => setToken(key, e.target.value as never)}
                  className="h-10 w-12 rounded-lg border border-[#1D1D1F]/15 cursor-pointer shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#1D1D1F]">{label}</div>
                  <input
                    className="mt-1 w-full bg-transparent text-xs font-mono text-[#6E6E73] focus:outline-none"
                    value={String(t[key])}
                    onChange={(e) => setToken(key, e.target.value as never)}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className={`${cardCls} p-5 lg:col-span-5 space-y-4`}>
          <h3 className="text-base font-bold text-[#1D1D1F]">Typography, Motion & Brand Mark</h3>
          <div>
            <label className={labelCls}>Font Family</label>
            <select className={selectCls} value={t.fontFamily} onChange={(e) => setToken('fontFamily', e.target.value as typeof t.fontFamily)}>
              <option value="Manrope">Manrope (Recommended)</option>
              <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
              <option value="DM Sans">DM Sans</option>
              <option value="System">System Sans</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Card Border Radius ({t.borderRadiusPx}px)</label>
            <input
              type="range"
              min={8}
              max={36}
              value={t.borderRadiusPx}
              onChange={(e) => setToken('borderRadiusPx', Number(e.target.value))}
              className="w-full accent-[#007AFF]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Animation Intensity</label>
              <select className={selectCls} value={t.animationIntensity} onChange={(e) => setToken('animationIntensity', e.target.value as typeof t.animationIntensity)}>
                <option value="none">None</option>
                <option value="subtle">Subtle</option>
                <option value="expressive">Expressive</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Header Style</label>
              <select className={selectCls} value={t.headerStyle} onChange={(e) => setToken('headerStyle', e.target.value as typeof t.headerStyle)}>
                <option value="frosted">Frosted Glass</option>
                <option value="solid">Solid Crisp</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Logo Prefix</label>
              <input className={inputCls} value={t.logoTextPrimary} onChange={(e) => setToken('logoTextPrimary', e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>Logo Accent</label>
              <input className={inputCls} value={t.logoTextAccent} onChange={(e) => setToken('logoTextAccent', e.target.value)} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Logo Image URL (optional)</label>
            <input className={`${inputCls} font-mono`} value={t.logoImageUrl} onChange={(e) => setToken('logoImageUrl', e.target.value)} placeholder="Leave empty to use wordmark" />
          </div>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 7. ENQUIRIES QUEUE
// =========================================================================
export function EnquiriesPanel({ state }: { state: EnterpriseStoreState }) {
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const filtered = state.enquiries.filter((e) =>
    `${e.name} ${e.company} ${e.email} ${e.service_interest} ${e.reference_no}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const convertToClient = (enqId: number) => {
    const enq = state.enquiries.find((e) => e.id === enqId);
    if (!enq) return;
    mutateEnterpriseState(
      (d) => {
        const nextId = d.clients.reduce((m, c) => Math.max(m, c.id), 0) + 1;
        d.clients.unshift({
          id: nextId,
          client_code: `CC-${String(nextId + 100)}`,
          organization_name: enq.company || enq.name,
          organization_type: 'Lead Conversion',
          website: '',
          billing_address: enq.location || '',
          service_address: enq.location || '',
          city: enq.location || 'Ooty',
          state_code: '33',
          state_name: 'Tamil Nadu',
          country: 'India',
          pin_code: '',
          gstin: '',
          pan: '',
          onboarding_date: todayISO(),
          account_manager: 'Unassigned',
          status: 'Onboarding',
          tags: [enq.service_interest].filter(Boolean),
          notes: `Converted from enquiry ${enq.reference_no}: ${enq.message}`,
          contacts: [
            {
              id: uid('ct'),
              name: enq.name,
              designation: 'Primary Contact',
              email: enq.email,
              phone: enq.phone,
              whatsapp: enq.phone,
              isPrimary: true,
            },
          ],
          documents: [],
          created_at: todayISO(),
        });
        const target = d.enquiries.find((e) => e.id === enqId);
        if (target) target.status = 'Converted';
      },
      { action: 'Convert Enquiry', module: 'Enquiries', target: enq.reference_no, details: `Created CRM client for ${enq.company || enq.name}.` }
    );
    setNotice({ type: 'success', text: `Converted ${enq.company || enq.name} into a CRM client.` });
  };

  return (
    <div>
      <SectionHeader
        title="Website Enquiries"
        description="Leads submitted through the public website appear here in real time and can convert straight to CRM."
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      <div className={`${cardCls} p-4 mb-5`}>
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-[#6E6E73] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input className={`${inputCls} pl-10`} placeholder="Search enquiries..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="space-y-3">
        {filtered.map((enq) => (
          <div key={enq.id} className={`${cardCls} p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4`}>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-xs text-[#6E6E73]">{enq.reference_no}</span>
                <h4 className="font-bold text-[#1D1D1F]">{enq.company || enq.name}</h4>
                <StatusText status={enq.status} />
              </div>
              <p className="text-xs text-[#6E6E73]">
                {enq.name} · {enq.email} · {enq.phone || 'No phone'} · {enq.location} · Service: <strong className="text-[#123B5D]">{enq.service_interest || 'General'}</strong>
              </p>
              <p className="text-sm text-[#1D1D1F]/80 pt-1">{enq.message}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                className={`${selectCls} w-auto py-1.5 text-xs`}
                value={enq.status}
                onChange={(e) =>
                  mutateEnterpriseState((d) => {
                    const target = d.enquiries.find((x) => x.id === enq.id);
                    if (target) target.status = e.target.value as typeof enq.status;
                  })
                }
              >
                <option value="New">New</option>
                <option value="Contacted">Contacted</option>
                <option value="Qualified">Qualified</option>
                <option value="Converted">Converted</option>
                <option value="Archived">Archived</option>
              </select>
              {enq.status !== 'Converted' && (
                <button type="button" onClick={() => convertToClient(enq.id)} className={btnPrimaryCls}>
                  <UserPlus className="w-3.5 h-3.5" /> Convert to Client
                </button>
              )}
              <button
                type="button"
                className={btnIconCls}
                onClick={() =>
                  mutateEnterpriseState((d) => {
                    d.enquiries = d.enquiries.filter((x) => x.id !== enq.id);
                  })
                }
              >
                <Trash2 className="w-4 h-4 text-[#DC2626]" />
              </button>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <EmptyState title="No enquiries found" description="New website enquiries will appear here automatically." />
        )}
      </div>
    </div>
  );
}
