; Inno Setup script. Built in CI: iscc /DAppVersion=x.y.z packaging\windows\burnbox.iss
; Expects dist\stage\burnbox-windows-amd64.exe.
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
AppId={{6B2F7C2E-5C1D-4C58-8E5B-4D7D3A1F0B11}
AppName=Burnbox
AppVersion={#AppVersion}
AppPublisher=Burnbox
DefaultDirName={autopf}\Burnbox
DefaultGroupName=Burnbox
OutputDir=..\..\dist
OutputBaseFilename=burnbox-{#AppVersion}-windows-amd64-setup
Compression=lzma2
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
WizardStyle=modern
UninstallDisplayName=Burnbox

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"
Name: "autostart"; Description: "Start Burnbox when I sign in"; Flags: unchecked

[Dirs]
; The config is written by the app, so it lives outside the install folder and survives upgrades.
Name: "{userappdata}\Burnbox"

[Files]
Source: "..\..\dist\stage\burnbox-windows-amd64.exe"; DestDir: "{app}"; DestName: "burnbox.exe"; Flags: ignoreversion
Source: "..\..\burnbox.example.json"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
; Opens the browser, then runs the server in a console window (close it to stop Burnbox).
Name: "{group}\Burnbox"; Filename: "{cmd}"; Parameters: "/c start """" http://localhost:8080 && ""{app}\burnbox.exe"" -config ""{userappdata}\Burnbox\burnbox.json"""; WorkingDir: "{userappdata}\Burnbox"; IconFilename: "{app}\burnbox.exe"
Name: "{group}\Uninstall Burnbox"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Burnbox"; Filename: "{cmd}"; Parameters: "/c start """" http://localhost:8080 && ""{app}\burnbox.exe"" -config ""{userappdata}\Burnbox\burnbox.json"""; WorkingDir: "{userappdata}\Burnbox"; IconFilename: "{app}\burnbox.exe"; Tasks: desktopicon
Name: "{userstartup}\Burnbox"; Filename: "{app}\burnbox.exe"; Parameters: "-config ""{userappdata}\Burnbox\burnbox.json"""; WorkingDir: "{userappdata}\Burnbox"; Flags: runminimized; Tasks: autostart

[Run]
Filename: "{cmd}"; Parameters: "/c start """" http://localhost:8080 && ""{app}\burnbox.exe"" -config ""{userappdata}\Burnbox\burnbox.json"""; WorkingDir: "{userappdata}\Burnbox"; Description: "Start Burnbox now"; Flags: postinstall nowait skipifsilent
