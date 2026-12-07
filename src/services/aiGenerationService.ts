import { openRouterService } from '../lib/openrouter';
import { LogService } from './logService';
import { ContextService, CompanyProfileContext, UserProfileContext } from './contextService';
import { supabase } from '../lib/supabase';
import { inSectionWritingOrder, produceSection } from '../agents/responsePipeline';
import { PieceReview } from '../types';

export interface SectionControl {
  review: PieceReview | null;
  sources: string[];
}

interface GenerationParams {
  sectionId: string;
  sectionTitle: string;
  prompt: string;
  globalPrompt?: string;
  marketContext: any;
  knowledgeContext: any[];
  imageAssets?: any[];
  companyProfile?: CompanyProfileContext | null;
  userProfile?: UserProfileContext | null;
  useMarketContext: boolean;
  useKnowledgeContext: boolean;
  marketTitle: string;
  useMarketPro?: boolean;
  /** Sections déjà rédigées du même mémoire, que celle-ci doit respecter. */
  previousSections?: Array<{ title: string; content: string }>;
}

export class AIGenerationService {
  private static instance: AIGenerationService;
  private logService: LogService;
  private contextService: ContextService;
  private adminPromptsCache: Record<string, string> | null = null;
  private sectionControls = new Map<string, SectionControl>();

  constructor() {
    this.logService = LogService.getInstance();
    this.contextService = ContextService.getInstance();
  }

  static getInstance(): AIGenerationService {
    if (!AIGenerationService.instance) {
      AIGenerationService.instance = new AIGenerationService();
    }
    return AIGenerationService.instance;
  }

  async loadAdminPrompts(): Promise<Record<string, string>> {
    if (this.adminPromptsCache) return this.adminPromptsCache;

    try {
      const { data, error } = await supabase
        .from('admin_prompts')
        .select('section_key, prompt_content')
        .eq('prompt_type', 'technical_memory')
        .eq('is_active', true);

      if (error) {
        console.warn('[AIGenerationService] Error loading admin prompts:', error);
        return {};
      }

      const promptMap: Record<string, string> = {};
      data?.forEach(p => {
        if (p.section_key && p.prompt_content) {
          promptMap[p.section_key] = p.prompt_content;
        }
      });

      this.adminPromptsCache = promptMap;
      this.logService.addLog(`📋 Prompts admin chargés: ${Object.keys(promptMap).length} prompts actifs`);
      return promptMap;
    } catch (error) {
      console.warn('[AIGenerationService] Failed to load admin prompts:', error);
      return {};
    }
  }

  getAdminPromptForSection(sectionId: string, adminPrompts: Record<string, string>): string | null {
    return adminPrompts[sectionId] || null;
  }

  /**
   * Verdict et sources de la dernière rédaction d'une section. Vide si la section a été
   * rédigée directement, sans l'équipe d'agents : elle n'a alors pas été contrôlée.
   */
  getSectionControl(sectionId: string): SectionControl {
    return this.sectionControls.get(sectionId) || { review: null, sources: [] };
  }

  clearPromptsCache(): void {
    this.adminPromptsCache = null;
  }

  async generateSectionContent(params: GenerationParams): Promise<string> {
    const {
      sectionId,
      sectionTitle,
      prompt,
      globalPrompt,
      marketContext,
      knowledgeContext,
      imageAssets = [],
      companyProfile = null,
      userProfile = null,
      useMarketContext,
      useKnowledgeContext,
      marketTitle,
      useMarketPro = false
    } = params;

    this.sectionControls.delete(sectionId);
    this.logService.addLog(`Génération de la section: ${sectionTitle}`);
    this.logService.addLog(`Contextes utilisés:`);
    this.logService.addLog(`   Profil entreprise: ${companyProfile?.company_name ? `OUI (${companyProfile.company_name})` : 'NON'}`);
    this.logService.addLog(`   Profil utilisateur: ${userProfile?.full_name ? `OUI (${userProfile.full_name})` : 'NON'}`);
    this.logService.addLog(`   Marché: ${useMarketContext && marketContext ? 'OUI' : 'NON'}`);
    this.logService.addLog(`   Base connaissance: ${useKnowledgeContext && knowledgeContext.length > 0 ? `OUI (${knowledgeContext.length} docs)` : 'NON'}`);
    this.logService.addLog(`   Images disponibles: ${imageAssets.length > 0 ? `OUI (${imageAssets.length} images)` : 'NON'}`);

    try {
      const finalPrompt = this.buildFinalPrompt(globalPrompt, prompt, sectionTitle);
      this.logService.addLog(`Prompt final: ${finalPrompt.length} caractères`);

      // Les sections du mémoire passent par l'équipe d'agents : bibliothèque de réponse,
      // dossier du client, stratégie, puis contrôle et correction.
      if (sectionId !== 'ideal_format_analysis') {
        try {
          return await this.generateWithAgents(params, finalPrompt);
        } catch (agentError) {
          this.logService.addLog(`⚠️ Équipe d'agents indisponible (${(agentError as Error).message}) : rédaction directe`);
        }
      }

      const contextualPrompt = this.contextService.buildContextualPrompt(
        finalPrompt,
        sectionTitle,
        marketContext,
        knowledgeContext,
        useMarketContext,
        useKnowledgeContext,
        imageAssets,
        companyProfile,
        userProfile
      );

      this.logService.addLog('🤖 Envoi vers l\'IA...');
      const generatedContent = await openRouterService.generateTechnicalMemorySection(
        sectionTitle,
        contextualPrompt,
        marketContext ? `Marché: ${marketContext.title}` : `Marché: ${marketTitle}`,
        useMarketPro
      );

      this.logService.addLog(`✅ Contenu généré: ${generatedContent.length} caractères`);
      this.logService.addLog(`🎉 Section "${sectionTitle}" terminée avec succès!`);
      
      return generatedContent;
    } catch (error) {
      const errorMessage = (error as Error).message;
      this.logService.addLog(`❌ Erreur génération: ${errorMessage}`);
      
      return `# Erreur de génération

Une erreur s'est produite lors de la génération du contenu : ${errorMessage}

Veuillez vérifier votre configuration IA ou réessayer plus tard.`;
    }
  }

  private formatImageAssets(imageAssets: any[]): string {
    const valid = imageAssets.filter(asset => asset.ai_description);
    if (valid.length === 0) return '';
    const lines = valid.map(asset => `- ${asset.name} : ${asset.ai_description} — code d'insertion : ![${asset.name}](asset:${asset.id})`);
    return [
      '=== IMAGES DISPONIBLES ===',
      ...lines,
      "(N'insère une image, avec son code d'insertion exact, que si elle illustre vraiment cette section.)",
      '=== FIN DES IMAGES ===',
    ].join('\n');
  }

  private async generateWithAgents(params: GenerationParams, finalPrompt: string): Promise<string> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('utilisateur non connecté');

    const profile = params.companyProfile;
    const companyBlock = profile?.company_name
      ? this.contextService.formatCompanyProfileForPrompt(profile)
      : ["=== PROFIL DE L'ENTREPRISE CANDIDATE ===", "(Aucun profil renseigné : n'invente aucune information sur l'entreprise.)", '=== FIN ==='].join('\n');

    const result = await produceSection({
      userId: user.id,
      sectionTitle: params.sectionTitle,
      instructions: finalPrompt,
      market: params.marketContext || null,
      companyBlock,
      imagesBlock: this.formatImageAssets(params.imageAssets || []),
      useMarketContext: params.useMarketContext,
      useClientDocuments: params.useKnowledgeContext,
      previousSections: params.previousSections,
      onStep: step => {
        if (step.status === 'en_cours') this.logService.addLog(`🧑‍💼 ${step.name} — ${step.label}`);
        else if (step.status === 'termine' && step.detail) this.logService.addLog(`   ✓ ${step.name} : ${step.detail}`);
        else if (step.status === 'erreur') this.logService.addLog(`   ✗ ${step.name} : ${step.detail}`);
      },
    });

    this.sectionControls.set(params.sectionId, { review: result.review, sources: result.sources });

    if (result.sources.length > 0) {
      this.logService.addLog(`📚 Sources utilisées pour « ${params.sectionTitle} » : ${result.sources.join(', ')}`);
    }
    if (result.review) {
      const r = result.review;
      this.logService.addLog(
        `🛡️ Contrôle de « ${params.sectionTitle} » : ${r.verdict === 'conforme' ? 'conforme' : 'réserves'} (${r.score}/100, ${r.corrections} correction)`
      );
      r.issues.filter(i => i.gravite !== 'mineur').forEach(i => this.logService.addLog(`   ⚠️ ${i.probleme}`));
      r.points_a_confirmer.forEach(p => this.logService.addLog(`   ✏️ À confirmer : ${p}`));
    }
    this.logService.addLog(`🎉 Section "${params.sectionTitle}" terminée (${result.content.length} caractères)`);
    return result.content;
  }

  private buildFinalPrompt(globalPrompt?: string, sectionPrompt?: string, sectionTitle?: string): string {
    let finalPrompt = '';
    
    if (globalPrompt && globalPrompt.trim()) {
      finalPrompt += `# Instructions générales pour le mémoire technique\n\n${globalPrompt.trim()}\n\n`;
      finalPrompt += `---\n\n`;
    }
    
    if (sectionTitle) {
      finalPrompt += `# Section: ${sectionTitle}\n\n`;
    }
    
    if (sectionPrompt && sectionPrompt.trim()) {
      finalPrompt += `## Instructions spécifiques pour cette section\n\n${sectionPrompt.trim()}`;
    }
    
    return finalPrompt;
  }
  async generateAllSections(
    sections: any[],
    params: Omit<GenerationParams, 'sectionId' | 'sectionTitle' | 'prompt'> & { globalPrompt?: string; useMarketPro?: boolean },
    onSectionUpdate: (sectionId: string, updates: any) => Promise<void>
  ): Promise<void> {
    // Une section après l'autre, dans l'ordre de rédaction : chacune lit les précédentes.
    const sectionsToGenerate = inSectionWritingOrder(sections.filter(section => !section.content && section.isEnabled !== false));
    if (sectionsToGenerate.length === 0) return;

    // Textes déjà rédigés, tenus à jour au fil de la chaîne.
    const written = new Map<string, string>();
    sections.forEach(section => {
      if (section.content && section.isEnabled !== false) written.set(section.id, section.content);
    });
    const previousFor = (sectionId: string) =>
      sections
        .filter(other => other.id !== sectionId && written.has(other.id))
        .map(other => ({ title: other.title, content: written.get(other.id)! }));

    const adminPrompts = await this.loadAdminPrompts();

    this.logService.addLog(`🔥 Rédaction en chaîne de ${sectionsToGenerate.length} sections, chacune s'appuyant sur les précédentes,${params.globalPrompt ? ' et prompt global' : ''}`);

    const results: Array<{ success: boolean; sectionTitle: string; error?: string }> = [];
    for (const [index, section] of sectionsToGenerate.entries()) {
      results.push(await (async () => {
      this.logService.addLog(`📋 Démarrage ${index + 1}/${sectionsToGenerate.length}: ${section.title}`);

      try {
        // La section quitte la file d'attente : c'est elle qui est rédigée maintenant.
        await onSectionUpdate(section.id, { isQueued: false });
        const adminPrompt = this.getAdminPromptForSection(section.id, adminPrompts);
        const sectionPrompt = adminPrompt || section.defaultPrompt;
        if (adminPrompt) {
          this.logService.addLog(`   📋 Prompt admin utilisé pour "${section.title}"`);
        }

        const generatedContent = await this.generateSectionContent({
          ...params,
          sectionId: section.id,
          sectionTitle: section.title,
          prompt: sectionPrompt,
          globalPrompt: params.globalPrompt,
          useMarketPro: params.useMarketPro || false,
          previousSections: previousFor(section.id)
        });
        written.set(section.id, generatedContent);

        this.logService.addLog(`✅ ${section.title} terminé (${generatedContent.length} caractères)`);
        await onSectionUpdate(section.id, { content: generatedContent, isGenerating: false, isQueued: false, ...this.getSectionControl(section.id) });

        return { success: true, sectionTitle: section.title };
      } catch (error) {
        this.logService.addLog(`❌ Erreur ${section.title}: ${(error as Error).message}`);

        const errorContent = `# ${section.title}

## Erreur de génération

Une erreur s'est produite lors de la génération automatique de cette section.

Veuillez vérifier votre configuration IA ou générer cette section individuellement.`;

        await onSectionUpdate(section.id, { content: errorContent, isGenerating: false, isQueued: false });

        return { success: false, sectionTitle: section.title, error: (error as Error).message };
      }
      })());
    }

    const successCount = results.filter(r => r.success).length;
    const errorCount = results.filter(r => !r.success).length;

    this.logService.addLog(`🎊 Génération parallèle terminée! ✅ ${successCount} succès, ❌ ${errorCount} erreurs`);
  }
}