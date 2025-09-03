#!/usr/bin/env node
/**
 * Created by Ayelet Technology Private Limited
 */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { UnrealCodeAnalyzer } from './analyzer.js';
import { GAME_GENRES, GameGenre, GenreFlag } from './types/game-genres.js';
import { z } from "zod";
import { LogLevel, Logger } from './logger.js';
import { program } from 'commander';

const logger = new Logger();
class UnrealAnalyzerServer {
  private server: Server;
  private analyzer: UnrealCodeAnalyzer;

  constructor() {
    this.server = new Server(
      {
        name: 'unreal-analyzer',
        version: '0.1.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.analyzer = new UnrealCodeAnalyzer();
    this.setupToolHandlers();
    
    this.server.onerror = (error: Error) => console.error('[MCP Error]', error);
    process.on('SIGINT', async () => {
      await this.server.close();
      process.exit(0);
    });
  }

  private setupToolHandlers() {
    let funsName1: z.ZodObject<{ method: z.ZodLiteral<string> }> = z.object({
      method: z.literal('tools/list')
    });

    this.server.setRequestHandler(funsName1, async () => ({
      tools: [
        {
          name: 'set_unreal_path',
          description: 'Set the path to Unreal Engine source code',
          inputSchema: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
                description: 'Absolute path to Unreal Engine source directory',
              },
              enableUHT: {
                type: 'boolean',
                description: 'Enable UnrealHeaderTool integration for accurate parsing',
                default: false,
              },
              uhtPath: {
                type: 'string',
                description: 'Optional: Path to UnrealBuildTool executable',
              },
            },
            required: ['path'],
          },
        },
        {
          name: 'set_custom_codebase',
          description: 'Set the path to a custom C++ codebase for analysis',
          inputSchema: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
                description: 'Absolute path to custom codebase directory',
              },
            },
            required: ['path'],
          },
        },
        {
          name: 'analyze_class',
          description: 'Get detailed information about a C++ class',
          inputSchema: {
            type: 'object',
            properties: {
              className: {
                type: 'string',
                description: 'Name of the class to analyze',
              },
            },
            required: ['className'],
          },
        },
        {
          name: 'find_class_hierarchy',
          description: 'Get the inheritance hierarchy for a class',
          inputSchema: {
            type: 'object',
            properties: {
              className: {
                type: 'string',
                description: 'Name of the class to analyze',
              },
              includeImplementedInterfaces: {
                type: 'boolean',
                description: 'Whether to include implemented interfaces',
                default: true,
              },
            },
            required: ['className'],
          },
        },
        {
          name: 'find_references',
          description: 'Find all references to a class, function, or variable',
          inputSchema: {
            type: 'object',
            properties: {
              identifier: {
                type: 'string',
                description: 'Name of the symbol to find references for',
              },
              type: {
                type: 'string',
                description: 'Type of symbol (class, function, variable)',
                enum: ['class', 'function', 'variable'],
              },
            },
            required: ['identifier'],
          },
        },
        {
          name: 'search_code',
          description: 'Search through code with context',
          inputSchema: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description: 'Search query (supports regex)',
              },
              filePattern: {
                type: 'string',
                description: 'File pattern to search in (e.g. *.h, *.cpp)',
                default: '*.{h,cpp}',
              },
              includeComments: {
                type: 'boolean',
                description: 'Whether to include comments in search',
                default: true,
              },
            },
            required: ['query'],
          },
        },
        {
          name: 'detect_patterns',
          description: 'Detect Unreal Engine patterns and suggest improvements',
          inputSchema: {
            type: 'object',
            properties: {
              filePath: {
                type: 'string',
                description: 'Path to the file to analyze',
              },
            },
            required: ['filePath'],
          },
        },
        {
          name: 'get_best_practices',
          description: 'Get Unreal Engine best practices and documentation for a specific concept',
          inputSchema: {
            type: 'object',
            properties: {
              concept: {
                type: 'string',
                description: 'Concept to get best practices for (e.g. UPROPERTY, Components, Events)',
                enum: ['UPROPERTY', 'UFUNCTION', 'Components', 'Events', 'Replication', 'Blueprints'],
              },
            },
            required: ['concept'],
          },
        },
        {
          name: 'analyze_subsystem',
          description: 'Analyze a specific Unreal Engine subsystem',
          inputSchema: {
            type: 'object',
            properties: {
              subsystem: {
                type: 'string',
                description: 'Name of the subsystem (e.g. Rendering, Physics)',
                enum: [
                  'Rendering',
                  'Physics',
                  'Audio',
                  'Networking',
                  'Input',
                  'AI',
                  'Animation',
                  'UI',
                ],
              },
            },
            required: ['subsystem'],
          },
        },
        {
          name: 'query_api',
          description: 'Search and retrieve Unreal Engine API documentation',
          inputSchema: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description: 'Search query for API documentation',
              },
              category: {
                type: 'string',
                description: 'Filter by category (Object, Actor, Structure, Component)',
                enum: ['Object', 'Actor', 'Structure', 'Component', 'Miscellaneous'],
              },
              module: {
                type: 'string',
                description: 'Filter by module (Core, RenderCore, etc.)',
              },
              includeExamples: {
                type: 'boolean',
                description: 'Include code examples in results',
                default: true,
              },
              maxResults: {
                type: 'number',
                description: 'Maximum number of results to return',
                default: 10,
              },
            },
            required: ['query'],
          },
        },
        {
          name: 'run_uht',
          description: 'Run UnrealHeaderTool to parse project headers',
          inputSchema: {
            type: 'object',
            properties: {
              projectPath: {
                type: 'string',
                description: 'Path to Unreal Engine project (.uproject file)',
              },
              targetName: {
                type: 'string',
                description: 'Optional: Name of the target to build',
              },
            },
            required: ['projectPath'],
          },
        },
        {
          name: 'get_uht_status',
          description: 'Get status of UnrealHeaderTool integration',
          inputSchema: {
            type: 'object',
            properties: {},
          },
        },
        {
          name: 'search_classes',
          description: 'Search for classes by name pattern',
          inputSchema: {
            type: 'object',
            properties: {
              pattern: {
                type: 'string',
                description: 'Pattern to search for (regex supported)',
              },
            },
            required: ['pattern'],
          },
        },
      ],
    }));
    
    let funsName2: z.ZodObject<{ method: z.ZodLiteral<string>, params:z.ZodAny }> = z.object({
      method: z.literal('tools/call'),
      params: z.any()
    });

    this.server.setRequestHandler(funsName2, async (request) => {            
      const params = request.params;
      const name = params.name;
      logger.log(LogLevel.INFO, 'name111111111111:'+ name);
      logger.log(LogLevel.INFO, 'params22222222222222:'+ JSON.stringify(request, null, 2));      
      
      // Zod validation
      const parsed = params.arguments;
      
      // Initialization check
      if (this.requiresInitialization(name) && !this.analyzer.isInitialized()) {
        throw new Error('No codebase initialized. Use set_unreal_path or set_custom_codebase first.');
      }

      // Routing logic
      switch (name) {
        case 'analyze_class':
          return this.handleAnalyzeClass(parsed);
        case 'find_class_hierarchy':
          return this.handleFindClassHierarchy(parsed);
        case 'find_references':
          return this.handleFindReferences(parsed);
        case 'search_code':
          return this.handleSearchCode(parsed);
        case 'analyze_subsystem':
          return this.handleAnalyzeSubsystem(parsed);
        case 'query_api':
          return this.handleQueryApi(parsed);
        case 'detect_patterns':
          return this.handleDetectPatterns(parsed);
        case 'get_best_practices':
          return this.handleGetBestPractices(parsed);
        case 'set_unreal_path':
          return this.handleSetUnrealPath(parsed);
        case 'set_custom_codebase':
          return this.handleSetCustomCodebase(parsed);
        case 'run_uht':
          return this.handleRunUHT(parsed);
        case 'get_uht_status':
          return this.handleGetUHTStatus();
        case 'search_classes':
          return this.handleSearchClasses(parsed);
        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    });
  }

  private requiresInitialization(toolName: string): boolean {
    const analysisTools = [
      'analyze_class', 'find_class_hierarchy', 
      'find_references', 'search_code', 
      'analyze_subsystem', 'query_api'
    ];
    return analysisTools.includes(toolName);
  }
  

  private async handleSetUnrealPath(args: any) {
    try {
      await this.analyzer.initialize(args.path, {
        enableUHT: args.enableUHT || false,
        uhtPath: args.uhtPath
      });
      
      let message = `Successfully set Unreal Engine path to: ${args.path}`;
      const status = this.analyzer.getUHTStatus();
      if (status.enabled) {
        message += `\nUHT integration: ${status.ready ? 'Ready' : 'Initialized (run UHT to load data)'}`;
        if (status.stats) {
          message += `\nLoaded: ${status.stats.classes} classes, ${status.stats.structs} structs from ${status.stats.modules} modules`;
        }
      }
      
      return {
        content: [
          {
            type: 'text',
            text: message,
          },
        ],
      };
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Failed to set Unreal Engine path');
    }
  }

  private async handleSetCustomCodebase(args: any) {
    try {
      await this.analyzer.initializeCustomCodebase(args.path);
      return {
        content: [
          {
            type: 'text',
            text: `Successfully set custom codebase path to: ${args.path}`,
          },
        ],
      };
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Failed to set custom codebase path');
    }
  }

  private async handleAnalyzeClass(args: any) {
    try {
      const classInfo = await this.analyzer.analyzeClass(args.className);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(classInfo, null, 2),
          },
        ],
      };
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Failed to analyze class');
    }
  }

  private async handleFindClassHierarchy(args: any) {
    try {
      const hierarchy = await this.analyzer.findClassHierarchy(
        args.className,
        args.includeImplementedInterfaces
      );
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(hierarchy, null, 2),
          },
        ],
      };
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Failed to find class hierarchy');
    }
  }

  private async handleFindReferences(args: any) {
    try {
      const references = await this.analyzer.findReferences(
        args.identifier,
        args.type
      );
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(references, null, 2),
          },
        ],
      };
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Failed to find references');
    }
  }

  private async handleSearchCode(args: any) {
    try {
      const results = await this.analyzer.searchCode(
        args.query,
        args.filePattern,
        args.includeComments
      );
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(results, null, 2),
          },
        ],
      };
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Failed to search code');
    }
  }

  private async handleDetectPatterns(args: any) {
    try {
      const fileContent = await require('fs').promises.readFile(args.filePath, 'utf8');
      const patterns = await this.analyzer.detectPatterns(fileContent, args.filePath);
      
      // Format the output to be more readable in Cline
      const formattedPatterns = patterns.map(match => {
        return {
          pattern: match.pattern.name,
          description: match.pattern.description,
          location: `${match.file}:${match.line}`,
          context: match.context,
          improvements: match.suggestedImprovements?.join('\n'),
          documentation: match.pattern.documentation,
          bestPractices: match.pattern.bestPractices.join('\n'),
          examples: match.pattern.examples.join('\n'),
        };
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(formattedPatterns, null, 2),
          },
        ],
      };
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Failed to detect patterns');
    }
  }

  private async handleGetBestPractices(args: any) {
    const bestPractices: { [key: string]: any } = {
      'UPROPERTY': {
        description: 'Property declaration for Unreal reflection system',
        bestPractices: [
          'Use appropriate specifiers (EditAnywhere, BlueprintReadWrite)',
          'Consider replication needs (Replicated, ReplicatedUsing)',
          'Group related properties with categories',
          'Use Meta tags for validation and UI customization',
        ],
        examples: [
          'UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Combat")\nfloat Health;',
          'UPROPERTY(Replicated, Meta = (ClampMin = "0.0"))\nfloat Speed;',
        ],
        documentation: 'https://docs.unrealengine.com/5.0/en-US/unreal-engine-uproperty-specifier-reference/',
      },
      'UFUNCTION': {
        description: 'Function declaration for Unreal reflection system',
        bestPractices: [
          'Use BlueprintCallable for functions that can be called from Blueprints',
          'Use BlueprintPure for functions without side effects',
          'Consider using BlueprintNativeEvent for overridable functions',
          'Add categories and tooltips for better organization',
        ],
        examples: [
          'UFUNCTION(BlueprintCallable, Category = "Combat")\nvoid TakeDamage(float DamageAmount);',
          'UFUNCTION(BlueprintPure, Category = "Stats")\nfloat GetHealthPercentage() const;',
        ],
        documentation: 'https://docs.unrealengine.com/5.0/en-US/ufunctions-in-unreal-engine/',
      },
      'Components': {
        description: 'Component setup and management in Unreal Engine',
        bestPractices: [
          'Create components in constructor using CreateDefaultSubobject',
          'Set up component hierarchy properly',
          'Initialize component properties in constructor',
          'Consider component replication needs',
        ],
        examples: [
          'MeshComponent = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Mesh"));\nRootComponent = MeshComponent;',
          'CollisionComponent->SetupAttachment(RootComponent);',
        ],
        documentation: 'https://docs.unrealengine.com/5.0/en-US/components-in-unreal-engine/',
      },
      'Events': {
        description: 'Event handling and delegation in Unreal Engine',
        bestPractices: [
          'Bind events in BeginPlay and unbind in EndPlay',
          'Use weak pointers for delegate bindings',
          'Consider using BlueprintAssignable for Blueprint events',
          'Handle edge cases and null checks',
        ],
        examples: [
          'DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnHealthChanged, float, NewHealth);',
          'OnHealthChanged.AddDynamic(this, &AMyActor::HandleHealthChanged);',
        ],
        documentation: 'https://docs.unrealengine.com/5.0/en-US/delegates-in-unreal-engine/',
      },
      'Replication': {
        description: 'Network replication in Unreal Engine',
        bestPractices: [
          'Mark properties with Replicated specifier',
          'Implement GetLifetimeReplicatedProps',
          'Use ReplicatedUsing for property change callbacks',
          'Consider replication conditions (COND_*)',
        ],
        examples: [
          'void GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const;',
          'UPROPERTY(ReplicatedUsing = OnRep_Health)\nfloat Health;',
        ],
        documentation: 'https://docs.unrealengine.com/5.0/en-US/networking-overview-for-unreal-engine/',
      },
      'Blueprints': {
        description: 'Blueprint integration and exposure',
        bestPractices: [
          'Use appropriate function and property specifiers',
          'Organize functions and properties into categories',
          'Add tooltips and descriptions',
          'Consider Blueprint/C++ interaction patterns',
        ],
        examples: [
          'UCLASS(Blueprintable, BlueprintType)',
          'UFUNCTION(BlueprintImplementableEvent)',
        ],
        documentation: 'https://docs.unrealengine.com/5.0/en-US/blueprints-and-cpp-in-unreal-engine/',
      },
    };

    const concept = bestPractices[args.concept];
    if (!concept) {
      throw new Error(`Unknown concept: ${args.concept}`);
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(concept, null, 2),
        },
      ],
    };
  }

  private async handleAnalyzeSubsystem(args: any) {
    try {
      const subsystemInfo = await this.analyzer.analyzeSubsystem(args.subsystem);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(subsystemInfo, null, 2),
          },
        ],
      };
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Failed to analyze subsystem');
    }
  }

  private async handleQueryApi(args: any) {
    try {
      const results = await this.analyzer.queryApiReference(args.query, {
        category: args.category,
        module: args.module,
        includeExamples: args.includeExamples,
        maxResults: args.maxResults,
      });

      // Format results for better readability
      const formattedResults = results.map(result => ({
        class: result.reference.className,
        description: result.reference.description,
        module: result.reference.module,
        category: result.reference.category,
        syntax: result.reference.syntax,
        examples: result.reference.examples,
        remarks: result.reference.remarks,
        documentation: result.learningResources[0]?.url,
        relevance: result.relevance,
      }));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(formattedResults, null, 2),
          },
        ],
      };
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Failed to query API documentation');
    }
  }

  private async handleRunUHT(args: any) {
    try {
      if (!this.analyzer.getUHTStatus().enabled) {
        throw new Error('UHT is not enabled. Initialize with enableUHT option first.');
      }
      
      await this.analyzer.runUHT(args.projectPath, args.targetName);
      const status = this.analyzer.getUHTStatus();
      
      let message = `Successfully ran UnrealHeaderTool for project: ${args.projectPath}`;
      if (status.stats) {
        message += `\nLoaded: ${status.stats.classes} classes, ${status.stats.structs} structs from ${status.stats.modules} modules`;
      }
      
      return {
        content: [
          {
            type: 'text',
            text: message,
          },
        ],
      };
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Failed to run UHT');
    }
  }

  private async handleGetUHTStatus() {
    const status = this.analyzer.getUHTStatus();
    
    let message = `UHT Status:\n`;
    message += `Enabled: ${status.enabled}\n`;
    message += `Ready: ${status.ready}`;
    
    if (status.stats) {
      message += `\n\nStatistics:\n`;
      message += `Modules: ${status.stats.modules}\n`;
      message += `Classes: ${status.stats.classes}\n`;
      message += `Structs: ${status.stats.structs}`;
    }
    
    if (!status.enabled) {
      message += '\n\nTo enable UHT, initialize with enableUHT option or use --enable-uht command-line flag.';
    } else if (!status.ready) {
      message += '\n\nUHT is enabled but no data is loaded. Run the run_uht tool to parse project headers.';
    }
    
    return {
      content: [
        {
          type: 'text',
          text: message,
        },
      ],
    };
  }

  private async handleSearchClasses(args: any) {
    try {
      const classes = await this.analyzer.searchClasses(args.pattern);
      
      // Format results for better readability
      const formattedClasses = classes.map(c => ({
        name: c.name,
        file: c.file,
        line: c.line,
        superclasses: c.superclasses,
        methodCount: c.methods.length,
        propertyCount: c.properties.length,
      }));
      
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(formattedClasses, null, 2),
          },
        ],
      };
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Failed to search classes');
    }
  }

  async run() {    
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('Unreal Engine Analyzer MCP server running on stdio');
  }
}

// Parse command-line arguments
program
  .option('--engine-path <path>', 'Path to Unreal Engine installation')
  .option('--uht-path <path>', 'Path to UnrealBuildTool executable')
  .option('--enable-uht', 'Enable UnrealHeaderTool integration')
  .option('--project-path <path>', 'Path to Unreal Engine project (.uproject)')
  .option('--target-name <name>', 'Name of the target to build (for UHT)')
  .parse(process.argv);

const options = program.opts();

async function main() {
  const server = new UnrealAnalyzerServer();
  
  // Initialize with CLI options if provided
  if (options.enginePath) {
    console.error('Initializing with engine path:', options.enginePath);
    try {
      await server['analyzer'].initialize(options.enginePath, {
        uhtPath: options.uhtPath,
        enableUHT: options.enableUht
      });
      
      // Run UHT if project path is provided
      if (options.enableUht && options.projectPath) {
        console.error('Running UHT for project:', options.projectPath);
        await server['analyzer'].runUHT(options.projectPath, options.targetName);
      }
    } catch (error) {
      console.error('Failed to initialize from CLI options:', error);
    }
  }
  
  await server.run();
}

main().catch(console.error);
