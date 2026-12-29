import type { AudioAsset, SoundtrackSelection } from '../../types/soundStudio';
import type { WrappedProject } from '../../data/seed';
import type { AttributionReportEntry } from '../contracts/licence.types';
import type { ProjectAttributionReport } from '../contracts/audio-project.types';
import { getLicensedTrackById } from '../../lib/sound/licensedAudioService';
import { getSoundEffectById } from '../../lib/sound/originalSoundService';
import { buildStandardAudioLicence, evaluateAudioRights } from './audio-rights.service';

export function buildAttributionEntryForAsset(params: {
  assetId: string;
  title: string;
  creator: string;
  sourceName: string;
  sourceUrl?: string;
  licenceIdentifier?: string;
  licenceName?: string;
  licenceUrl?: string;
  attributionRequired: boolean;
  attributionText?: string;
  modificationsMade?: string;
}): AttributionReportEntry {
  const licenceLabel = params.licenceName || params.licenceIdentifier || 'Unspecified Licence';
  const defaultAttribution = params.attributionRequired
    ? `"${params.title}" by ${params.creator} — ${licenceLabel} (via ${params.sourceName})${params.licenceUrl ? ` · ${params.licenceUrl}` : ''}`
    : `"${params.title}" by ${params.creator} — ${licenceLabel}`;
  return {
    assetId: params.assetId,
    title: params.title,
    creator: params.creator,
    sourceName: params.sourceName,
    sourceUrl: params.sourceUrl,
    licenceName: licenceLabel,
    licenceUrl: params.licenceUrl,
    attributionRequired: params.attributionRequired,
    attributionText: params.attributionText || defaultAttribution,
    modificationsMade: params.modificationsMade,
  };
}

/**
 * Generates a complete pre-export Rights & Attribution Report for a Wrapped
 * project, inspecting the attached background soundtrack, optional narration,
 * and all scene sound effects.
 */
export function generateProjectAttributionReport(
  project: WrappedProject,
  userAudioAssets: AudioAsset[]
): ProjectAttributionReport {
  const entries: AttributionReportEntry[] = [];
  const warnings: string[] = [];
  let hasUnverifiedRights = false;
  const st: SoundtrackSelection | undefined = project.soundtrack;

  const inspectUserAsset = (asset: AudioAsset, modificationsMade?: string) => {
    const prov = asset.provenance;
    const licence = buildStandardAudioLicence({
      identifier: prov?.licenceCode || (asset.userRightsConfirmed ? 'user-declared' : 'unknown'),
      name: prov?.licenceName || asset.licence?.licenceName || asset.licence?.provider,
      url: prov?.licenceUrl || asset.licence?.licenceUrl,
      creator: prov?.creator || asset.artist,
      title: asset.title,
      sourceLabel: prov?.providerLabel || (asset.source === 'user-local' ? 'My Audio (Local Device)' : asset.originLabel || 'Sound Studio'),
      sourceUrl: prov?.sourcePageUrl,
    });
    const decision = evaluateAudioRights(licence, {
      userRightsConfirmed: asset.userRightsConfirmed,
    });
    if (!decision.canExport || decision.requiresManualReview) {
      hasUnverifiedRights = true;
      decision.blockingReasons.forEach(r => warnings.push(`${asset.title}: ${r}`));
    }
    decision.warnings.forEach(w => warnings.push(`${asset.title}: ${w}`));

    entries.push(
      buildAttributionEntryForAsset({
        assetId: asset.id,
        title: asset.title,
        creator: prov?.creator || asset.artist || 'Personal Audio',
        sourceName: prov?.providerLabel || (asset.source === 'user-local' ? 'My Audio (This Device)' : 'Sound Studio'),
        sourceUrl: prov?.sourcePageUrl,
        licenceIdentifier: licence.identifier,
        licenceName: licence.name,
        licenceUrl: licence.url,
        attributionRequired: licence.attributionRequired,
        attributionText: prov?.attributionText || asset.licence?.rights?.attributionText || licence.attributionText,
        modificationsMade,
      })
    );
  };

  if (st) {
    const mods: string[] = [];
    if (st.trimStartSec > 0 || (st.durationSec > 0 && st.trimEndSec > 0 && st.trimEndSec < st.durationSec - 0.2)) {
      mods.push(`Trimmed (${st.trimStartSec.toFixed(1)}s–${st.trimEndSec.toFixed(1)}s)`);
    }
    if (st.fadeInSec > 0 || st.fadeOutSec > 0) {
      mods.push(`Fades (${st.fadeInSec}s in / ${st.fadeOutSec}s out)`);
    }
    if (st.loop) mods.push('Looped for project duration');
    const modSummary = mods.length > 0 ? mods.join(', ') : 'Synchronized with Wrapped visual scenes';

    const localMatch = userAudioAssets.find(a => a.id === st.trackId);
    const licensedMatch = getLicensedTrackById(st.trackId);

    if (localMatch) {
      inspectUserAsset(localMatch, modSummary);
    } else if (licensedMatch) {
      entries.push(
        buildAttributionEntryForAsset({
          assetId: licensedMatch.id,
          title: licensedMatch.title,
          creator: licensedMatch.artist,
          sourceName: 'The TechSpace Sound Library',
          licenceIdentifier: 'owner-created',
          licenceName: 'The TechSpace Original Asset Licence',
          attributionRequired: Boolean(licensedMatch.licence.rights.attributionRequired),
          attributionText: licensedMatch.licence.rights.attributionText,
          modificationsMade: modSummary,
        })
      );
    } else {
      hasUnverifiedRights = true;
      warnings.push(
        `Soundtrack "${st.title}" (${st.trackId}) could not be matched in your current audio library. Re-import or pick a replacement track before exporting.`
      );
      entries.push(
        buildAttributionEntryForAsset({
          assetId: st.trackId,
          title: st.title,
          creator: st.artist || 'Unknown',
          sourceName: st.source,
          licenceName: st.licenceSummary || 'Unresolved Audio Reference',
          attributionRequired: Boolean(st.attributionText),
          attributionText: st.attributionText,
          modificationsMade: modSummary,
        })
      );
    }

    // Narration asset check
    if (st.narrationAssetId) {
      const narrationAsset = userAudioAssets.find(a => a.id === st.narrationAssetId);
      if (narrationAsset) {
        inspectUserAsset(narrationAsset, 'Mixed as voiceover narration track');
      } else {
        hasUnverifiedRights = true;
        warnings.push(`Narration track "${st.narrationTitle || st.narrationAssetId}" is missing from My Audio.`);
      }
    }

    // Scene SFX cues
    const seenSfx = new Set<string>();
    for (const cue of st.sceneCues || []) {
      if (seenSfx.has(cue.soundEffectId)) continue;
      seenSfx.add(cue.soundEffectId);
      const sfx = getSoundEffectById(cue.soundEffectId);
      if (sfx) {
        entries.push(
          buildAttributionEntryForAsset({
            assetId: sfx.id,
            title: sfx.title,
            creator: 'The TechSpace Studio',
            sourceName: 'The TechSpace Sound Library',
            licenceIdentifier: 'owner-created',
            licenceName: 'The TechSpace Original Sound Effect Licence',
            attributionRequired: false,
            modificationsMade: 'Scene transition cue',
          })
        );
      }
    }
  }

  return {
    projectId: project.id,
    projectTitle: project.title || 'Untitled Wrapped',
    generatedAt: new Date().toISOString(),
    entries,
    hasRequiredAttributions: entries.some(e => e.attributionRequired),
    hasUnverifiedRights,
    warnings: Array.from(new Set(warnings)),
  };
}

export function formatAttributionReportAsText(report: ProjectAttributionReport): string {
  const lines: string[] = [
    `Audio Credits & Attribution — ${report.projectTitle}`,
    `Generated: ${new Date(report.generatedAt).toLocaleString()}`,
    '',
  ];
  if (report.entries.length === 0) {
    lines.push('No audio tracks or sound effects attached to this project.');
    return lines.join('\n');
  }
  for (const entry of report.entries) {
    lines.push(`• ${entry.attributionText}`);
    if (entry.sourceUrl) lines.push(`  Source: ${entry.sourceUrl}`);
    if (entry.licenceUrl) lines.push(`  Licence: ${entry.licenceUrl}`);
    if (entry.modificationsMade) lines.push(`  Edits: ${entry.modificationsMade}`);
  }
  return lines.join('\n');
}
