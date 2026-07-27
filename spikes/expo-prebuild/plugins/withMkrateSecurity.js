const { AndroidConfig, withAndroidManifest, withDangerousMod, withInfoPlist } = require('expo/config-plugins');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const BACKUP_RULES = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup disableIfNoEncryptionCapabilities="true">
    <exclude domain="root" path="." />
    <exclude domain="file" path="." />
    <exclude domain="database" path="." />
    <exclude domain="sharedpref" path="." />
    <exclude domain="external" path="." />
  </cloud-backup>
  <device-transfer>
    <exclude domain="root" path="." />
    <exclude domain="file" path="." />
    <exclude domain="database" path="." />
    <exclude domain="sharedpref" path="." />
    <exclude domain="external" path="." />
  </device-transfer>
</data-extraction-rules>
`;

function withMkrateSecurity(config) {
  config = withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    application.$['android:allowBackup'] = 'false';
    application.$['android:fullBackupContent'] = 'false';
    application.$['android:dataExtractionRules'] = '@xml/mkrate_data_extraction_rules';
    return mod;
  });

  config = withDangerousMod(config, ['android', (mod) => {
    const xmlDirectory = join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    mkdirSync(xmlDirectory, { recursive: true });
    writeFileSync(join(xmlDirectory, 'mkrate_data_extraction_rules.xml'), BACKUP_RULES, 'utf8');
    return mod;
  }]);

  return withInfoPlist(config, (mod) => {
    mod.modResults.UIFileSharingEnabled = false;
    mod.modResults.LSSupportsOpeningDocumentsInPlace = false;
    return mod;
  });
}

module.exports = withMkrateSecurity;
