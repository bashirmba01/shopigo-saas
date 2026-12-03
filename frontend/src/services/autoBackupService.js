import { api } from '../api';

export const AUTO_BACKUP_STORAGE_KEYS = {
  CONFIG: 'school_auto_backup_config',
  SNAPSHOTS: 'school_backup_snapshots',
};

export const DEFAULT_BACKUP_CONFIG = {
  enabled: true,
  frequency: 'daily', // daily, weekly, monthly
  time: '22:00', // HH:MM
  lastBackupDate: null,
  lastBackupStatus: null,
  lastBackupMessage: null,
  autoDownload: true,
  keepSnapshotsCount: 10,
};

class AutoBackupService {
  constructor() {
    this.timer = null;
    this.isRunning = false;
  }

  getConfig() {
    if (typeof window === 'undefined') return { ...DEFAULT_BACKUP_CONFIG };
    try {
      const raw = localStorage.getItem(AUTO_BACKUP_STORAGE_KEYS.CONFIG);
      if (raw) return { ...DEFAULT_BACKUP_CONFIG, ...JSON.parse(raw) };
    } catch (e) {
      console.error('Error reading auto-backup config:', e);
    }
    return { ...DEFAULT_BACKUP_CONFIG };
  }

  saveConfig(patch) {
    const current = this.getConfig();
    const updated = { ...current, ...patch };
    if (typeof window !== 'undefined') {
      localStorage.setItem(AUTO_BACKUP_STORAGE_KEYS.CONFIG, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('school_autobackup_config_changed', { detail: updated }));
    }
    return updated;
  }

  getSnapshots() {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(AUTO_BACKUP_STORAGE_KEYS.SNAPSHOTS);
      if (raw) return JSON.parse(raw);
    } catch (e) {
      console.error('Error reading backup snapshots:', e);
    }
    return [];
  }

  saveSnapshots(snapshots) {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(AUTO_BACKUP_STORAGE_KEYS.SNAPSHOTS, JSON.stringify(snapshots));
    } catch (e) {
      console.warn('Snapshot quota exceeded, trimming:', e);
      try {
        const trimmed = snapshots.slice(0, 3);
        localStorage.setItem(AUTO_BACKUP_STORAGE_KEYS.SNAPSHOTS, JSON.stringify(trimmed));
      } catch {}
    }
  }

  init() {
    if (typeof window === 'undefined') return;
    if (this.timer) clearInterval(this.timer);

    // Run check every 60 seconds
    this.timer = setInterval(() => this.checkAndTrigger(), 60000);
    // Initial check after 5 seconds of app launch
    setTimeout(() => this.checkAndTrigger(), 5000);
  }

  async checkAndTrigger() {
    if (this.isRunning) return;
    const config = this.getConfig();
    if (!config.enabled) return;

    const now = new Date();
    const currentHourMin = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const todayStr = now.toISOString().slice(0, 10);

    // Check if target time reached
    if (currentHourMin !== config.time) return;

    // Check frequency constraints
    if (config.lastBackupDate === todayStr) return; // Already ran today

    if (config.frequency === 'weekly' && now.getDay() !== 0) { // Sunday only
      return;
    }
    if (config.frequency === 'monthly' && now.getDate() !== 1) { // 1st of month only
      return;
    }

    await this.triggerBackup('auto');
  }

  async triggerBackup(triggerType = 'manual') {
    if (this.isRunning) return null;
    this.isRunning = true;

    try {
      // 1. Fetch academic backup snapshot from backend
      const snapshotData = await api('/api/school/backup/academic');
      const now = new Date();
      const timestamp = now.toISOString();
      const dateTag = timestamp.replace(/[:.]/g, '-');
      const filename = `academic_backup_${triggerType}_${dateTag}.json`;
      const jsonString = JSON.stringify(snapshotData, null, 2);
      const sizeBytes = new Blob([jsonString]).size;

      // 2. Prepare snapshot record
      const snapshotRecord = {
        id: `snap_${Date.now()}`,
        timestamp,
        filename,
        sizeBytes,
        triggerType,
        counts: snapshotData.counts || {},
        jsonData: jsonString,
      };

      // 3. Save to snapshot history
      const config = this.getConfig();
      const existing = this.getSnapshots();
      const updated = [snapshotRecord, ...existing].slice(0, config.keepSnapshotsCount || 10);
      this.saveSnapshots(updated);

      // 4. Update config last status
      this.saveConfig({
        lastBackupDate: now.toISOString().slice(0, 10),
        lastBackupStatus: 'success',
        lastBackupMessage: `Backup completed successfully (${(sizeBytes / 1024).toFixed(1)} KB)`,
      });

      // 5. Auto-download if enabled
      if (config.autoDownload && typeof window !== 'undefined') {
        this.downloadSnapshotFile(filename, jsonString);
      }

      window.dispatchEvent(new CustomEvent('school_backup_completed', { detail: snapshotRecord }));
      return snapshotRecord;
    } catch (err) {
      console.error('Backup failed:', err);
      this.saveConfig({
        lastBackupStatus: 'failed',
        lastBackupMessage: err.message || 'Backup failed',
      });
      throw err;
    } finally {
      this.isRunning = false;
    }
  }

  downloadSnapshotFile(filename, jsonString) {
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}

export const autoBackupService = new AutoBackupService();
