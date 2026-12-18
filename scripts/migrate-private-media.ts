// DRY RUN by default. No public objects are deleted by this script.
// Pass --premium-only for a read-only plan of non-deleted premium originals and videos.
// Run from the backend root with a backed-up staging database first.
import { CopyObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { r2 } from '../src/config/r2';
import prisma from '../src/config/prisma';
import { PRIVATE_OBJECT_PREFIX, privateBucket, resolveStoredObject } from '../src/services/r2.service';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';

const apply = process.argv.includes('--apply');
const premiumOnly = process.argv.includes('--premium-only');
async function migrate() {
  if (premiumOnly && apply) throw new Error('--premium-only is a dry-run mode and cannot be combined with --apply');
  if (apply) privateBucket();
  let cursor: string | undefined;
  let migrated = 0, skipped = 0, planned = 0;
  while (true) {
    const rows = await prisma.wallpaper.findMany({
      ...(premiumOnly ? { where: { isPremium: true, deletedAt: null } } : {}),
      orderBy: { id: 'asc' }, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: 50, include: { wallpaperVariants: true },
    });
    if (!rows.length) break;
    for (const row of rows) {
      const oldPaths = [...new Set([row.originalPath, row.videoPath].filter((value): value is string => !!value && !value.startsWith(PRIVATE_OBJECT_PREFIX)))];
      if (!oldPaths.length) continue;
      const previewRefs = [row.displayPath, row.thumbnailPath, row.videoPreviewPath, row.videoThumbnailPath,
        ...row.wallpaperVariants.filter(v => !["ORIGINAL", "VIDEO"].includes(v.type)).map(v => v.url)];
      if (oldPaths.some(old => previewRefs.includes(old))) {
        console.error('REGENERATE_PUBLIC_PREVIEW_BEFORE_MIGRATION', row.id);
        skipped++;
        continue;
      }
      const replacements = new Map<string, string>();
      for (const old of oldPaths) {
        let source;
        try { source = resolveStoredObject(old); }
        catch { console.error('MANUAL_MIGRATION_REQUIRED', row.id); skipped++; continue; }
        if (!apply) {
          planned++;
          console.log('PLAN', JSON.stringify({ wallpaperId: row.id, oldKey: source.key }));
          continue;
        }
        const targetKey = 'migrated/' + randomUUID() + extname(source.key);
        const copySource = encodeURIComponent(source.bucket) + '/' + source.key.split('/').map(encodeURIComponent).join('/');
        const sourceHead = await r2.send(new HeadObjectCommand({ Bucket: source.bucket, Key: source.key }));
        await r2.send(new CopyObjectCommand({ Bucket: privateBucket(), Key: targetKey, CopySource: copySource,
          MetadataDirective: 'REPLACE', ContentType: sourceHead.ContentType, CacheControl: 'private, no-store' }));
        const destination = await r2.send(new HeadObjectCommand({ Bucket: privateBucket(), Key: targetKey }));
        if (destination.ContentLength !== sourceHead.ContentLength) throw new Error('Copy size mismatch: ' + row.id);
        replacements.set(old, PRIVATE_OBJECT_PREFIX + targetKey);
        console.log('COPIED', JSON.stringify({ wallpaperId: row.id, oldKey: source.key, targetKey }));
      }
      if (!apply || replacements.size !== oldPaths.length) continue;
      await prisma.$transaction(async tx => {
        // Only migrate this exact snapshot; pause catalog writes during migration.
        const changed = await tx.wallpaper.updateMany({
          where: { id: row.id, originalPath: row.originalPath, videoPath: row.videoPath },
          data: { originalPath: replacements.get(row.originalPath) || row.originalPath,
            videoPath: row.videoPath ? replacements.get(row.videoPath) || row.videoPath : null },
        });
        if (changed.count !== 1) throw new Error('Catalog changed during migration: ' + row.id);
        for (const [from, to] of replacements) {
          await tx.wallpaperVariant.updateMany({ where: { wallpaperId: row.id, url: from }, data: { url: to } });
        }
      });
      migrated++;
    }
    cursor = rows[rows.length - 1].id;
  }
  console.log(JSON.stringify({ apply, premiumOnly, planned, migrated, skipped }));
  if (skipped) process.exitCode = 1;
}
migrate().catch(error => { console.error('Migration stopped:', error instanceof Error ? error.message : 'Unknown error'); process.exitCode = 1; }).finally(() => prisma.$disconnect());
