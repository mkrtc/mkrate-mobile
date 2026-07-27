Pod::Spec.new do |s|
  s.name           = 'MkrateNativeSecurity'
  s.version        = '0.0.0'
  s.summary        = 'Fail-closed native security evidence boundary for Mkrate Mobile M1'
  s.description    = 'Application-owned Expo module boundary that never exports private key bytes or Noise state to JavaScript.'
  s.author         = 'Mkrate contributors'
  s.homepage       = 'https://github.com/mkrtc/mkrate-mobile'
  s.platforms      = { :ios => '17.0' }
  s.source         = { git: 'https://github.com/mkrtc/mkrate-mobile.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = '**/*.{h,m,mm,swift,hpp,cpp}'
end
