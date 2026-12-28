<p align="center">
  <a href="https://github.com/SpotX-Official/SpotX/releases"><img src=".github/Pic/logo.png" /></a>
</p>

<p align="center">
  <a href="https://t.me/spotify_windows_mod"><img src="https://spotx-official.github.io/images/shields/SpotX_Channel.svg"></a>
  <a href="https://t.me/SpotxCommunity"><img src="https://spotx-official.github.io/images/shields/SpotX_Community.svg"></a>
  <a href="https://github.com/SpotX-Official/SpotX-Bash"><img src="https://spotx-official.github.io/images/shields/SpotX_for_Mac&Linux.svg"></a>
  <a href="https://telegra.ph/SpotX-FAQ-09-19"><img src="https://spotx-official.github.io/images/shields/faq.svg"></a>
</p>

<h2> 
  <div align="center">
    <b>Patcher for Spotify Desktop Client on Windows </b>
  </div> 
</h2>

<p align="center">A personal edit of <a href="https://github.com/SpotX-Official/SpotX">SpotX</a> that adds a custom installation folder and themes. Please report problems with this edit here, not to the SpotX team.</p>

<p align="center"> •
  <a href="#requirements">Requirements</a> •
  <a href="#features">Features</a> •
  <a href="#installation--update">Installation</a> •
  <a href="#uninstall">Uninstall</a> •
  <a href="#faq">FAQ</a> •
  <a href="#disclaimer">Disclaimer</a>
</p>

<h1 id="requirements">Requirements</h1>

- **OS:** Windows 7-11
- **Spotify:** [Official desktop version](https://loadspot.vercel.app/) (Microsoft Store version is not suitable)
- **PowerShell:** 5.1 and above

<h1 id="features">Features</h1>

- **Blocks all banner, video, and audio ads** in the client
- **Hiding podcasts, episodes, and audiobooks** from the homepage (optional)
- **Block Spotify automatic updates** (optional)
- **[Install Spotify into any folder](#folder)**
- **[Themes](#themes)** with your own colors, font and background, which you can change inside Spotify
- **Some native experimental features have been changed**
- **Analytics sending has been disabled** 
- **Advanced installation [parameters](https://github.com/SpotX-Official/SpotX/discussions/60)**

<h1 id="installation--update">Installation / Update</h1>
<h3>Choose installation type:</h3>
<details>
<summary><small>Usual installation (New theme)</small></summary><p>
  
  #### During installation, you need to confirm some actions, also contains:
  
  - New theme activated (new right and left sidebar, some cover change)
  - All [experimental features](https://github.com/SpotX-Official/SpotX/discussions/50) included

  <h4> </h4>
  
#### Just download and run [Install_New_theme.bat](https://raw.githack.com/danhhuy4624/SpotX-personaledit/main/Install_New_theme.bat)

or

#### Run The following command in PowerShell:

```ps1
iex "& { $(iwr -useb 'https://raw.githubusercontent.com/danhhuy4624/SpotX-personaledit/refs/heads/main/run.ps1') } -choose_path -choose_theme -new_theme"
```

</details>
  

<details>
<summary><small>Usual installation (Old theme)</small></summary><p>
  
  #### During installation, you need to confirm some actions, also contains:
  - Forced installation of version 1.2.13 (since the old theme was removed in subsequent versions)
  - Old theme activated
  - Automatic blocking of Spotify updates
  - All [experimental features](https://github.com/SpotX-Official/SpotX/discussions/50) included

  <h4> </h4>
  
#### Just download and run [Install_Old_theme.bat](https://raw.githack.com/danhhuy4624/SpotX-personaledit/main/Install_Old_theme.bat)

or

#### Run The following command in PowerShell:

```ps1
iex "& { $(iwr -useb 'https://raw.githubusercontent.com/danhhuy4624/SpotX-personaledit/refs/heads/main/run.ps1') } -v 1.2.13.661.ga588f749 -confirm_spoti_recomended_over -block_update_on"
```

</details>
 
<details>
<summary><small>Full installation</small></summary><p>
  
  <h4>Full installation without confirmation, what does it do?</h4> 
  
  - New theme activated (new right and left sidebar, some cover change)
  - Hiding podcasts/episodes/audiobooks from the homepage
  - Activated [static theme](https://github.com/SpotX-Official/SpotX/discussions/50#discussioncomment-4096066) <kbd>spotify</kbd> for lyrics
  - Hiding [ad-like sections](https://github.com/SpotX-Official/SpotX/discussions/50#discussioncomment-4478943)
  - All [experimental features](https://github.com/SpotX-Official/SpotX/discussions/50) included
  - Removal of Spotify MS if it was found 
  - Installation of the recommended version of Spotify (if another client has already been found, it will be installed over) 
  - Blocking of Spotify updates
  - After the installation is completed, the client will autorun.
  
<h4> </h4>

#### Just download and run [Install_Auto.bat](https://raw.githack.com/danhhuy4624/SpotX-personaledit/main/scripts/Install_Auto.bat)

or

#### Run The following command in PowerShell:

```ps1
iex "& { $(iwr -useb 'https://raw.githubusercontent.com/danhhuy4624/SpotX-personaledit/refs/heads/main/run.ps1') } -confirm_uninstall_ms_spoti -confirm_spoti_recomended_over -podcasts_off -block_update_on -start_spoti -new_theme -adsections_off -lyrics_stat spotify"
```

</details>

<details>
<summary><small>Other types of installations</summary><p>

<details>
<summary><small>Installation for premium</small></summary><p>
  
  #### Usual installation only without ad blocking, for those who have a premium account, also contains:
  
  - New theme activated (new right and left sidebar, some cover change)
  - Disabled only audio ads in podcasts
  - All [experimental features](https://github.com/SpotX-Official/SpotX/discussions/50) included

  <h4> </h4>
  
#### Just download and run [Install_Prem.bat](https://raw.githack.com/danhhuy4624/SpotX-personaledit/main/scripts/Install_Prem.bat)

or

#### Run The following command in PowerShell:

```ps1
iex "& { $(iwr -useb 'https://raw.githubusercontent.com/danhhuy4624/SpotX-personaledit/refs/heads/main/run.ps1') } -premium -new_theme"
```

</details>

<details>
<summary><small>Installing with parameters</small></summary><p>

You can specify various parameters for a more flexible installation, more [details here](https://github.com/SpotX-Official/SpotX/discussions/60)

</details>

</details>

<h1 id="folder">Installation folder</h1>

`Install_New_theme.bat`, `Install_Old_theme.bat` and `Install_Prem.bat` ask where to install Spotify. Press Enter to keep the default folder, `%APPDATA%\Spotify`.

| Parameter | What it does |
| --- | --- |
| `-choose_path` | Asks for the folder during installation |
| `-SpotifyPath "D:\Spotify"` | Uses this folder without asking. Spotify is installed if it is not there yet, and patched if it is |

- Use a new or empty folder that you can write to without administrator rights.
- An existing Spotify in another folder is left as it is. The shortcuts will open the new one.
- Your Spotify settings and cache stay in `%APPDATA%\Spotify` and `%LOCALAPPDATA%\Spotify`.

<h1 id="themes">Themes</h1>

`Install_New_theme.bat` and `Install_Prem.bat` ask for a theme, a font and a background image. Themes are made for the new Spotify layout.

#### Change the theme inside Spotify

Click the palette button next to your profile picture, or press <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Y</kbd>. You can pick a theme and change the colors, font and background. To see the background more clearly, lower the sliders under **Opacity over the background**. Changes show right away and are kept when you restart Spotify. **Reset** goes back to what was chosen during installation.

The editor is added even if you install without a theme. Use `-theme_editor_off` to leave it out.

#### Set the theme during installation

| Parameter | What it does |
| --- | --- |
| `-choose_theme` | Asks for the theme, font and background |
| `-theme ocean` | `spotify`, `midnight`, `ocean`, `forest`, `sunset`, `rose` or `mono` |
| `-theme_font "Segoe UI"` | Name of an installed font, or path to a `.ttf`, `.otf`, `.woff` or `.woff2` file |
| `-theme_background "C:\Pictures\sea.jpg"` | Path or link to a `.jpg`, `.png`, `.webp` or `.gif` image, up to 25 MB |
| `-theme_file "C:\my-theme.json"` | Your own theme |

Example:

```ps1
iex "& { $(iwr -useb 'https://raw.githubusercontent.com/danhhuy4624/SpotX-personaledit/refs/heads/main/run.ps1') } -new_theme -SpotifyPath 'D:\Spotify' -theme ocean -theme_background 'C:\Pictures\sea.jpg'"
```

For your own theme, copy one block from [themes.json](themes/themes.json) into a new file, without its name, and change the values:

```json
{
    "colors": {
        "main": "#06191d",
        "elevated": "#0f2a30",
        "highlight": "#193c44",
        "text": "#e9fbfb",
        "subtext": "#9cc3c6",
        "accent": "#2dd4bf",
        "accentHover": "#5ee3d2",
        "onAccent": "#06191d"
    },
    "font": "Segoe UI",
    "background": "C:\\Pictures\\sea.jpg",
    "panelOpacity": 0.6,
    "barOpacity": 0.8,
    "cardOpacity": 0.7,
    "shade": 0.35,
    "blur": 0
}
```

`panelOpacity`, `barOpacity` and `cardOpacity` set how solid the panels, the player bar, and the cards and lists are over the background. `shade` darkens the background (all from 0 to 1), and `blur` is in pixels.

<h1 id="uninstall">Uninstall</h1>

- Just run [Uninstall.bat](https://raw.githack.com/danhhuy4624/SpotX-personaledit/main/Uninstall.bat)
  - It removes the patch from the folder this installer used last. For another folder, run `Uninstall.bat "D:\Spotify"`

or

- Reinstall Spotify ([Full uninstall Spotify](https://github.com/amd64fox/Uninstall-Spotify) recommended)

<h1 id="faq">FAQ</h1>

 Read [FAQ](https://telegra.ph/SpotX-FAQ-09-19)

<h1 id="disclaimer">Disclaimer</h1>

SpotX is a tool that modifies the official Spotify client, provided as an evaluation version — use it at your own risk.
