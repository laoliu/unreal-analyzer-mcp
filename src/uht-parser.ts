/**
 * UHT (UnrealHeaderTool) Parser Module
 * Provides cross-platform integration with UnrealBuildTool for accurate C++ parsing
 * Created by Ayelet Technology Private Limited
 */

import { platform } from 'os';
import { spawn, execSync } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';

export interface UHTClassInfo {
  name: string;
  superClass?: string;
  interfaces: string[];
  properties: UHTPropertyInfo[];
  functions: UHTFunctionInfo[];
  metadata: Record<string, string>;
  filePath: string;
  lineNumber: number;
}

export interface UHTPropertyInfo {
  name: string;
  type: string;
  flags: string[];
  metadata: Record<string, string>;
  category?: string;
  editCondition?: string;
  lineNumber: number;
}

export interface UHTFunctionInfo {
  name: string;
  returnType: string;
  parameters: UHTParameterInfo[];
  flags: string[];
  metadata: Record<string, string>;
  category?: string;
  lineNumber: number;
}

export interface UHTParameterInfo {
  name: string;
  type: string;
  defaultValue?: string;
  flags: string[];
}

export interface UHTModuleData {
  moduleName: string;
  classes: UHTClassInfo[];
  structs: UHTClassInfo[];
  enums: any[];
}

type PlatformType = 'win32' | 'darwin' | 'linux';

export class UHTParser {
  private ubtPath: string = '';
  private jsonCache: Map<string, UHTModuleData> = new Map();
  private platform: PlatformType;
  private enginePath: string = '';
  private isInitialized: boolean = false;
  private isWSL: boolean = false;

  constructor() {
    this.platform = this.detectPlatform();
    this.isWSL = this.detectWSL();
  }

  private detectPlatform(): PlatformType {
    const p = platform();
    if (p === 'win32') return 'win32';
    if (p === 'darwin') return 'darwin';
    return 'linux';
  }

  private detectWSL(): boolean {
    if (this.platform !== 'linux') return false;
    
    try {
      const versionInfo = fs.readFileSync('/proc/version', 'utf-8');
      return versionInfo.toLowerCase().includes('microsoft');
    } catch {
      return false;
    }
  }

  private convertToWindowsPath(wslPath: string): string {
    if (!this.isWSL) return wslPath;
    
    try {
      // Use wslpath to convert WSL path to Windows path
      const windowsPath = execSync(`wslpath -w "${wslPath}"`, { encoding: 'utf-8' }).trim();
      return windowsPath;
    } catch (error) {
      console.error(`Failed to convert WSL path to Windows: ${wslPath}`, error);
      return wslPath;
    }
  }

  private convertToWSLPath(windowsPath: string): string {
    if (!this.isWSL) return windowsPath;
    
    try {
      // Use wslpath to convert Windows path to WSL path
      const wslPath = execSync(`wslpath -u "${windowsPath}"`, { encoding: 'utf-8' }).trim();
      return wslPath;
    } catch (error) {
      console.error(`Failed to convert Windows path to WSL: ${windowsPath}`, error);
      return windowsPath;
    }
  }

  public async initialize(enginePath: string, explicitUhtPath?: string): Promise<void> {
    this.enginePath = this.normalizePath(enginePath);
    
    if (explicitUhtPath) {
      this.ubtPath = this.normalizePath(explicitUhtPath);
    } else {
      this.ubtPath = await this.findUBT(this.enginePath);
    }

    await this.checkPlatformRequirements();
    this.isInitialized = true;
    
    const displayPath = this.isWSL ? `${this.ubtPath} (WSL mode)` : this.ubtPath;
    console.error(`UHT initialized for ${this.platform} at: ${displayPath}`);
  }

  private normalizePath(inputPath: string): string {
    // Convert Windows paths to Unix on WSL
    if (process.platform === 'linux' && inputPath.match(/^[A-Z]:/)) {
      // Convert C:\path to /mnt/c/path for WSL
      const converted = inputPath
        .replace(/^([A-Z]):/i, (match, drive) => `/mnt/${drive.toLowerCase()}`)
        .replace(/\\/g, '/');
      return converted;
    }

    // Normalize path separators for the platform
    return path.normalize(inputPath);
  }

  private async findUBT(enginePath: string): Promise<string> {
    const paths = this.getPlatformPaths();

    // Try each possible UBT location
    for (const possiblePath of paths) {
      const fullPath = path.join(enginePath, possiblePath);
      try {
        await fs.promises.access(fullPath, fs.constants.F_OK);
        return fullPath;
      } catch {
        // Continue to next path
      }
    }

    throw new Error(`Could not find UnrealBuildTool in engine path: ${enginePath}`);
  }

  private getPlatformPaths(): string[] {
    // In WSL, we need to look for Windows executables
    if (this.isWSL) {
      return [
        'Engine/Binaries/DotNET/UnrealBuildTool/UnrealBuildTool.exe',
        'Engine/Binaries/DotNET/UnrealBuildTool.exe',
        'Engine/Build/BatchFiles/RunUBT.bat'
      ];
    }
    
    switch (this.platform) {
      case 'win32':
        return [
          'Engine/Binaries/DotNET/UnrealBuildTool/UnrealBuildTool.exe',
          'Engine/Binaries/DotNET/UnrealBuildTool.exe',
          'Engine/Build/BatchFiles/RunUBT.bat'
        ];
      case 'darwin':
        return [
          'Engine/Binaries/DotNET/UnrealBuildTool/UnrealBuildTool',
          'Engine/Binaries/DotNET/UnrealBuildTool',
          'Engine/Build/BatchFiles/Mac/RunUBT.sh'
        ];
      case 'linux':
        return [
          'Engine/Binaries/DotNET/UnrealBuildTool/UnrealBuildTool',
          'Engine/Binaries/DotNET/UnrealBuildTool',
          'Engine/Build/BatchFiles/Linux/RunUBT.sh'
        ];
    }
  }

  private async checkPlatformRequirements(): Promise<void> {
    // Check for .NET or Mono on Unix-like systems
    if (this.platform === 'linux' || this.platform === 'darwin') {
      try {
        // Check for dotnet first
        await this.executeCommand('dotnet', ['--version']);
        console.error('Found .NET runtime');
      } catch {
        // Try mono as fallback
        try {
          await this.executeCommand('mono', ['--version']);
          console.error('Found Mono runtime');
        } catch {
          console.error('Neither .NET nor Mono found. UnrealBuildTool may not run properly.');
        }
      }
    }

    // Ensure UBT has execute permissions on Unix-like systems
    if (this.platform !== 'win32' && this.ubtPath) {
      try {
        const stats = await fs.promises.stat(this.ubtPath);
        if (!(stats.mode & 0o111)) {
          await fs.promises.chmod(this.ubtPath, stats.mode | 0o111);
          console.error('Added execute permissions to UBT');
        }
      } catch (error) {
        console.error('Could not check/set UBT permissions:', error);
      }
    }
  }

  private async executeCommand(command: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = spawn(command, args);
      let output = '';
      let errorOutput = '';

      proc.stdout?.on('data', (data) => {
        output += data.toString();
      });

      proc.stderr?.on('data', (data) => {
        errorOutput += data.toString();
      });

      proc.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`Command failed with code ${code}: ${errorOutput}`));
        } else {
          resolve(output);
        }
      });

      proc.on('error', (error) => {
        reject(error);
      });
    });
  }

  public async runUHT(projectPath?: string, targetName?: string): Promise<void> {
    if (!this.isInitialized) {
      throw new Error('UHTParser not initialized. Call initialize() first.');
    }

    const args = this.buildUHTCommand(projectPath || '', targetName);
    console.error(`Running UHT with args: ${args.join(' ')}`);
    
    await this.executeUBT(args);
    await this.loadJSONFiles(projectPath || '');
  }

  private buildUHTCommand(projectPath: string, targetName?: string): string[] {
    // Platform-specific target configuration
    const platform = this.isWSL ? 'Win64' : this.getPlatformName();
    const config = 'Development';
    
    // Build command arguments according to UHT documentation
    const args: string[] = [
      '-Mode=UnrealHeaderTool',
      '-Json',       // Enable JSON exporter
      '-NoCodeGen'   // Don't generate code files  
    ];

    if (targetName && projectPath) {
      // Convert project path to Windows format if in WSL
      const windowsProjectPath = this.isWSL ? this.convertToWindowsPath(projectPath) : projectPath;
      
      // For project targets, the entire target spec is one argument
      // Format: -Target="MyGameEditor Win64 Development -Project=\"C:/Path/To/MyGame.uproject\""
      const targetSpec = `${targetName}Editor ${platform} ${config} -Project="${windowsProjectPath}"`;
      args.push('-Target=' + targetSpec);
    } else {
      // For engine targets
      const targetSpec = `UnrealEditor ${platform} ${config}`;
      args.push('-Target=' + targetSpec);
    }

    return args;
  }

  private getPlatformName(): string {
    switch (this.platform) {
      case 'win32':
        return 'Win64';
      case 'darwin':
        return 'Mac';
      case 'linux':
        return 'Linux';
      default:
        return 'Win64';
    }
  }

  private async executeUBT(args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const isScript = this.ubtPath.endsWith('.sh') || this.ubtPath.endsWith('.bat');

      let proc;
      if (this.platform === 'win32' || this.isWSL) {
        // In WSL, we're running a Windows executable
        if (this.isWSL) {
          // For WSL, we can directly execute Windows .exe files
          // WSL2 automatically handles the execution
          const windowsEnginePath = this.convertToWindowsPath(this.enginePath);
          
          proc = spawn(this.ubtPath, args, {
            cwd: this.enginePath,  // Use WSL path for cwd
            env: {
              ...process.env,
              // Ensure Windows paths are used in the environment
              WSLENV: 'WT_SESSION:WT_PROFILE_ID'
            }
          });
        } else if (isScript) {
          // Use cmd.exe for .bat files on Windows
          proc = spawn('cmd.exe', ['/c', this.ubtPath, ...args], {
            cwd: this.enginePath
          });
        } else {
          // Direct execution for .exe on Windows
          proc = spawn(this.ubtPath, args, {
            cwd: this.enginePath
          });
        }
      } else {
        if (isScript) {
          // Use shell script directly on Unix-like systems
          proc = spawn('/bin/sh', [this.ubtPath, ...args], {
            cwd: this.enginePath
          });
        } else {
          // Try with dotnet first, then mono, then direct
          if (fs.existsSync('/usr/bin/dotnet')) {
            proc = spawn('dotnet', [this.ubtPath, ...args], {
              cwd: this.enginePath
            });
          } else if (fs.existsSync('/usr/bin/mono')) {
            proc = spawn('mono', [this.ubtPath, ...args], {
              cwd: this.enginePath
            });
          } else {
            proc = spawn(this.ubtPath, args, {
              cwd: this.enginePath
            });
          }
        }
      }

      let output = '';
      let errorOutput = '';

      proc.stdout?.on('data', (data) => {
        output += data.toString();
        // Log progress for long-running operations
        const lines = data.toString().split('\n');
        for (const line of lines) {
          if (line.includes('Parsing') || line.includes('Writing')) {
            console.error('UHT:', line.trim());
          }
        }
      });

      proc.stderr?.on('data', (data) => {
        errorOutput += data.toString();
      });

      proc.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`UHT failed with code ${code}: ${errorOutput}\nOutput: ${output}`));
        } else {
          console.error('UHT completed successfully');
          resolve();
        }
      });

      proc.on('error', (error) => {
        reject(new Error(`Failed to start UHT: ${error.message}`));
      });
    });
  }

  private async loadJSONFiles(projectPath: string): Promise<void> {
    const intermediatePath = await this.findIntermediateDirectory(projectPath);
    console.error(`Loading JSON files from: ${intermediatePath}`);
    
    const jsonFiles = await this.findJSONFiles(intermediatePath);
    console.error(`Found ${jsonFiles.length} JSON files`);
    if (jsonFiles.length > 0) {
      console.error(`JSON files:`, jsonFiles.map(f => path.relative(intermediatePath, f)).slice(0, 5));
    }

    for (const file of jsonFiles) {
      try {
        const content = await fs.promises.readFile(file, 'utf-8');
        const data = JSON.parse(content);

        // Extract classes from the UHT JSON structure
        const classes: any[] = [];
        const structs: any[] = [];
        const enums: any[] = [];

        // UHT JSON has structure: Package -> Children (header files) -> Children (classes/structs/enums)
        const headerFiles = data.Children || [];
        for (const headerFile of headerFiles) {
          const declarations = headerFile.Children || [];
          for (const decl of declarations) {
            const engineClassName = decl.EngineClassName || '';
            const sourceName = decl.SourceName || '';
            
            if (engineClassName === 'Class') {
              classes.push({
                name: sourceName,
                superClass: decl.SuperClass?.SourceName || decl.Super || null,
                properties: decl.Properties || decl.Children?.filter((c: any) => c.EngineClassName === 'Property') || [],
                functions: decl.Functions || decl.Children?.filter((c: any) => c.EngineClassName === 'Function') || [],
                metadata: decl.MetaData || {},
                headerPath: headerFile.IncludeFilePath || headerFile.ModuleRelativeFilePath || '',
                lineNumber: decl.LineNumber || 0
              });
            } else if (engineClassName === 'ScriptStruct') {
              structs.push({
                name: sourceName,
                properties: decl.Properties || decl.Children?.filter((c: any) => c.EngineClassName === 'Property') || [],
                metadata: decl.MetaData || {},
                headerPath: headerFile.IncludeFilePath || headerFile.ModuleRelativeFilePath || '',
                lineNumber: decl.LineNumber || 0
              });
            } else if (engineClassName === 'Enum') {
              enums.push({
                name: sourceName,
                values: decl.EnumValues || decl.Children || [],
                metadata: decl.MetaData || {}
              });
            }
          }
        }

        // Cache by module name
        const moduleName = data.Module?.Name || path.basename(file, '.json');
        this.jsonCache.set(moduleName, {
          moduleName,
          classes,
          structs,
          enums
        });
        
        console.error(`Loaded ${classes.length} classes from ${moduleName}`);
      } catch (error) {
        console.error(`Failed to parse JSON file ${file}:`, error);
      }
    }
  }

  private async findIntermediateDirectory(projectPath: string): Promise<string> {
    // For projects, we need to return the project root to search both main project and plugins
    if (projectPath && projectPath !== '') {
      const projectDir = path.dirname(projectPath);
      return projectDir;
    }

    // For engine-only builds, return the engine intermediate path
    const platformDir = this.getPlatformIntermediateDir();
    const engineIntermediateEditor = path.join(
      this.enginePath,
      'Engine',
      'Intermediate',
      'Build',
      platformDir,
      'UnrealEditor',
      'Inc'
    );

    if (await this.directoryExists(engineIntermediateEditor)) {
      return engineIntermediateEditor;
    }

    // Fallback to engine base
    return path.join(this.enginePath, 'Engine', 'Intermediate', 'Build', platformDir);
  }

  private async directoryExists(dir: string): Promise<boolean> {
    try {
      const stats = await fs.promises.stat(dir);
      return stats.isDirectory();
    } catch {
      return false;
    }
  }

  private getPlatformIntermediateDir(): string {
    // In WSL, intermediate files are in Win64 directory
    if (this.isWSL) {
      return 'Win64';
    }
    
    switch (this.platform) {
      case 'win32':
        return 'Win64';
      case 'darwin':
        return 'Mac';
      case 'linux':
        return 'Linux';
    }
  }

  private async findJSONFiles(directory: string): Promise<string[]> {
    const files: string[] = [];
    const platformDir = this.getPlatformIntermediateDir();

    const walkDir = async (dir: string, depth: number = 0): Promise<void> => {
      // Limit depth to avoid scanning too deep
      if (depth > 15) return;
      
      try {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });

        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name);

          if (entry.isDirectory()) {
            // Look for UHT JSON files in specific paths
            if (entry.name === 'UHT' || 
                entry.name === 'Inc' || 
                entry.name === 'Intermediate' ||
                entry.name === 'Build' ||
                entry.name === 'UnrealEditor' ||
                entry.name === 'Plugins' ||
                entry.name === 'MotionCore' ||  // Add specific plugin name
                entry.name === platformDir ||
                entry.name === 'Win64') {
              await walkDir(fullPath, depth + 1);
            }
          } else if (entry.name.endsWith('.json')) {
            // Only include JSON files from UHT directories
            if (dir.includes('/UHT') || dir.includes('\\UHT')) {
              console.error(`Found UHT JSON: ${path.relative(directory, fullPath)}`);
              files.push(fullPath);
            }
          }
        }
      } catch (error) {
        // Log errors for debugging
        if (depth < 3) {
          console.error(`Could not read directory ${dir}`);
        }
      }
    };

    await walkDir(directory);
    return files;
  }

  public getClass(className: string): UHTClassInfo | null {
    for (const [moduleName, moduleData] of this.jsonCache) {
      const foundClass = moduleData.classes.find((c: any) => c.name === className);
      if (foundClass) {
        return this.convertUHTClassToClassInfo(foundClass);
      }
      
      const foundStruct = moduleData.structs.find((s: any) => s.name === className);
      if (foundStruct) {
        return this.convertUHTClassToClassInfo(foundStruct);
      }
    }
    return null;
  }

  public getAllClasses(): UHTClassInfo[] {
    const classes: UHTClassInfo[] = [];
    
    for (const [moduleName, moduleData] of this.jsonCache) {
      for (const classData of moduleData.classes) {
        classes.push(this.convertUHTClassToClassInfo(classData));
      }
      for (const structData of moduleData.structs) {
        classes.push(this.convertUHTClassToClassInfo(structData));
      }
    }
    
    return classes;
  }

  public searchClasses(pattern: string): UHTClassInfo[] {
    const regex = new RegExp(pattern, 'i');
    const results: UHTClassInfo[] = [];

    for (const [moduleName, moduleData] of this.jsonCache) {
      for (const classData of moduleData.classes) {
        if (regex.test(classData.name)) {
          results.push(this.convertUHTClassToClassInfo(classData));
        }
      }
      for (const structData of moduleData.structs) {
        if (regex.test(structData.name)) {
          results.push(this.convertUHTClassToClassInfo(structData));
        }
      }
    }

    return results;
  }

  private convertUHTClassToClassInfo(uhtClass: any): UHTClassInfo {
    return {
      name: uhtClass.name || '',
      superClass: uhtClass.superClass || uhtClass.parentClass,
      interfaces: uhtClass.interfaces || [],
      properties: this.convertProperties(uhtClass.properties || []),
      functions: this.convertFunctions(uhtClass.functions || []),
      metadata: uhtClass.metadata || {},
      filePath: uhtClass.filePath || uhtClass.headerPath || '',
      lineNumber: uhtClass.lineNumber || 0
    };
  }

  private convertProperties(properties: any[]): UHTPropertyInfo[] {
    return properties.map(prop => ({
      name: prop.name || '',
      type: prop.type || prop.cppType || '',
      flags: this.extractFlags(prop.propertyFlags || prop.flags),
      metadata: prop.metadata || {},
      category: prop.category,
      editCondition: prop.editCondition,
      lineNumber: prop.lineNumber || 0
    }));
  }

  private convertFunctions(functions: any[]): UHTFunctionInfo[] {
    return functions.map(func => ({
      name: func.name || '',
      returnType: func.returnType || func.returnProperty?.type || 'void',
      parameters: this.convertParameters(func.parameters || []),
      flags: this.extractFlags(func.functionFlags || func.flags),
      metadata: func.metadata || {},
      category: func.category,
      lineNumber: func.lineNumber || 0
    }));
  }

  private convertParameters(parameters: any[]): UHTParameterInfo[] {
    return parameters.map(param => ({
      name: param.name || '',
      type: param.type || param.cppType || '',
      defaultValue: param.defaultValue,
      flags: this.extractFlags(param.flags || [])
    }));
  }

  private extractFlags(flags: any): string[] {
    if (Array.isArray(flags)) {
      return flags;
    }
    if (typeof flags === 'string') {
      return flags.split('|').map(f => f.trim());
    }
    if (typeof flags === 'number') {
      // Convert bitflags to string array (would need flag definitions)
      return [];
    }
    return [];
  }

  public isInitializedAndReady(): boolean {
    return this.isInitialized && this.jsonCache.size > 0;
  }

  public clearCache(): void {
    this.jsonCache.clear();
  }

  public getCacheStats(): { modules: number; classes: number; structs: number } {
    let classCount = 0;
    let structCount = 0;

    for (const moduleData of this.jsonCache.values()) {
      classCount += moduleData.classes.length;
      structCount += moduleData.structs.length;
    }

    return {
      modules: this.jsonCache.size,
      classes: classCount,
      structs: structCount
    };
  }
}