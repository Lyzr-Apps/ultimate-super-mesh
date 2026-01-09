import { useState, useEffect, useRef } from 'react'
import { callAIAgent, type NormalizedAgentResponse } from '@/utils/aiAgent'
import { cn } from '@/lib/utils'
import {
  Terminal,
  Send,
  Loader2,
  ChevronRight,
  Code2,
  FileText,
  Clock,
  CheckCircle,
  XCircle,
  Copy,
  ArrowUp,
  ArrowDown,
  Sparkles,
  Database,
  Play,
  AlertCircle,
  Info,
  Zap
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'

// =============================================================================
// Agent IDs - from orchestrator
// =============================================================================
const CODING_ASSISTANT_AGENT_ID = "69610573c57d451439d4bcbf"
const SESSION_MANAGER_AGENT_ID = "6961058d5e0239738a838be6"
const CODE_EXECUTOR_AGENT_ID = "696105a7c57d451439d4bcd3"

// =============================================================================
// TypeScript Interfaces from test responses
// =============================================================================

interface CodeSnippet {
  language: string
  code: string
  description: string
}

interface CodingAssistantResult {
  response_type: string
  content: string
  code_snippets: CodeSnippet[]
  file_modifications: string[]
  suggestions: string[]
  related_files: string[]
}

interface SessionData {
  session_id: string
  session_name: string
  created_at: string
  updated_at: string
  message_count: number
  summary: string
}

interface ConversationHistoryItem {
  role: string
  content: string
  timestamp: string
}

interface SessionManagerResult {
  operation: string
  session_data?: SessionData
  sessions_list?: SessionData[]
  message: string
  conversation_history?: ConversationHistoryItem[]
}

interface CodeExecutorResult {
  operation: string
  execution_status: string
  files_modified: string[]
  command_output: string
  validation_errors: string[]
  diff_preview: string
  execution_summary: string
  requires_confirmation: boolean
}

interface MessageItem {
  type: 'user' | 'assistant' | 'system'
  content: string
  timestamp: string
  response?: NormalizedAgentResponse
  isStreaming?: boolean
}

// =============================================================================
// Command parsing and routing
// =============================================================================

function parseCommand(input: string): { command: string; args: string; agentId: string } {
  const trimmed = input.trim()

  // Coding Assistant commands
  if (trimmed.startsWith('/ask') || trimmed.startsWith('/explain') ||
      trimmed.startsWith('/debug') || trimmed.startsWith('/edit')) {
    const parts = trimmed.split(' ')
    const command = parts[0]
    const args = parts.slice(1).join(' ')
    return { command, args, agentId: CODING_ASSISTANT_AGENT_ID }
  }

  // Session Manager commands
  if (trimmed.startsWith('/session')) {
    const parts = trimmed.split(' ')
    const command = parts.slice(0, 2).join(' ') // "/session save", "/session list"
    const args = parts.slice(2).join(' ')
    return { command, args, agentId: SESSION_MANAGER_AGENT_ID }
  }

  // Code Executor commands
  if (trimmed.startsWith('/apply') || trimmed.startsWith('/run') || trimmed.startsWith('/diff')) {
    const parts = trimmed.split(' ')
    const command = parts[0]
    const args = parts.slice(1).join(' ')
    return { command, args, agentId: CODE_EXECUTOR_AGENT_ID }
  }

  // Default to coding assistant for natural language
  return { command: '/ask', args: trimmed, agentId: CODING_ASSISTANT_AGENT_ID }
}

function getCommandHelp(): string {
  return `Available Commands:

CODING ASSISTANT:
  /ask <question>        Ask a coding question
  /explain <topic>       Explain a concept or code
  /debug <issue>         Get debugging help
  /edit <request>        Request code edits

SESSION MANAGER:
  /session save <name>   Save current session
  /session list          List all sessions
  /session load <name>   Load a saved session
  /session delete <name> Delete a session

CODE EXECUTOR:
  /apply                 Apply pending code changes
  /run <command>         Execute a command
  /diff                  Show code diff preview

GENERAL:
  /help                  Show this help message
  /clear                 Clear conversation history

You can also type natural language questions without commands.`
}

// =============================================================================
// Inline Components
// =============================================================================

function StatusBar({ currentSession, fileCount }: { currentSession: string; fileCount: number }) {
  return (
    <div className="border-t border-gray-700 bg-gray-900 px-4 py-2 flex items-center justify-between text-xs">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <Database className="h-3 w-3 text-cyan-400" />
          <span className="text-gray-400">Session:</span>
          <span className="text-cyan-400 font-mono">{currentSession}</span>
        </div>
        <div className="flex items-center gap-2">
          <FileText className="h-3 w-3 text-green-400" />
          <span className="text-gray-400">Files indexed:</span>
          <span className="text-green-400">{fileCount}</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <div className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
        <span className="text-gray-400">Model: Claude Sonnet 4.5</span>
      </div>
    </div>
  )
}

function CodeBlock({ snippet }: { snippet: CodeSnippet }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    navigator.clipboard.writeText(snippet.code)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="my-3 rounded-lg border border-gray-700 bg-gray-950 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 bg-gray-900 border-b border-gray-700">
        <div className="flex items-center gap-2">
          <Code2 className="h-3 w-3 text-cyan-400" />
          <span className="text-xs text-gray-400 font-mono">{snippet.language}</span>
          {snippet.description && (
            <span className="text-xs text-gray-500">- {snippet.description}</span>
          )}
        </div>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1 text-xs text-gray-400 hover:text-cyan-400 transition-colors"
        >
          <Copy className="h-3 w-3" />
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-sm">
        <code className="text-green-400 font-mono leading-relaxed">
          {snippet.code.split('\n').map((line, i) => (
            <div key={i} className="flex">
              <span className="text-gray-600 select-none mr-4 text-right w-8">
                {i + 1}
              </span>
              <span>{line}</span>
            </div>
          ))}
        </code>
      </pre>
    </div>
  )
}

function DiffViewer({ diff }: { diff: string }) {
  return (
    <div className="my-3 rounded-lg border border-gray-700 bg-gray-950 overflow-hidden">
      <div className="px-3 py-2 bg-gray-900 border-b border-gray-700">
        <div className="flex items-center gap-2">
          <FileText className="h-3 w-3 text-yellow-400" />
          <span className="text-xs text-gray-400 font-mono">Diff Preview</span>
        </div>
      </div>
      <pre className="p-3 overflow-x-auto text-sm font-mono">
        {diff.split('\n').map((line, i) => {
          let className = 'text-gray-300'
          if (line.startsWith('+')) className = 'text-green-400'
          if (line.startsWith('-')) className = 'text-red-400'
          if (line.startsWith('@@')) className = 'text-cyan-400'

          return (
            <div key={i} className={className}>
              {line}
            </div>
          )
        })}
      </pre>
    </div>
  )
}

function CodingAssistantResponse({ result }: { result: CodingAssistantResult }) {
  return (
    <div className="space-y-2">
      {result.content && (
        <div className="text-gray-300 whitespace-pre-wrap leading-relaxed">
          {result.content}
        </div>
      )}

      {result.code_snippets?.map((snippet, i) => (
        <CodeBlock key={i} snippet={snippet} />
      ))}

      {result.suggestions && result.suggestions.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center gap-2 mb-2">
            <Sparkles className="h-4 w-4 text-yellow-400" />
            <span className="text-sm font-semibold text-yellow-400">Suggestions:</span>
          </div>
          <ul className="space-y-1 pl-4">
            {result.suggestions.map((suggestion, i) => (
              <li key={i} className="text-sm text-gray-400 list-disc">
                {suggestion}
              </li>
            ))}
          </ul>
        </div>
      )}

      {result.related_files && result.related_files.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center gap-2 mb-2">
            <FileText className="h-4 w-4 text-cyan-400" />
            <span className="text-sm font-semibold text-cyan-400">Related Files:</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {result.related_files.map((file, i) => (
              <Badge key={i} variant="outline" className="text-xs font-mono border-cyan-600 text-cyan-400">
                {file}
              </Badge>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function SessionManagerResponse({ result }: { result: SessionManagerResult }) {
  return (
    <div className="space-y-3">
      {result.message && (
        <div className="text-green-400 flex items-center gap-2">
          <CheckCircle className="h-4 w-4" />
          <span>{result.message}</span>
        </div>
      )}

      {result.session_data && (
        <Card className="bg-gray-900 border-gray-700">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm text-cyan-400 flex items-center gap-2">
              <Database className="h-4 w-4" />
              {result.session_data.session_name}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-gray-400">Session ID:</span>
              <span className="text-gray-300 font-mono">{result.session_data.session_id}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Messages:</span>
              <span className="text-green-400">{result.session_data.message_count}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Created:</span>
              <span className="text-gray-300">{new Date(result.session_data.created_at).toLocaleString()}</span>
            </div>
            {result.session_data.summary && (
              <div className="pt-2 border-t border-gray-700">
                <span className="text-gray-400 block mb-1">Summary:</span>
                <span className="text-gray-300">{result.session_data.summary}</span>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {result.sessions_list && result.sessions_list.length > 0 && (
        <div className="space-y-2">
          <div className="text-sm text-cyan-400 font-semibold">Available Sessions:</div>
          {result.sessions_list.map((session, i) => (
            <Card key={i} className="bg-gray-900 border-gray-700">
              <CardContent className="p-3 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-cyan-400 font-mono">{session.session_name}</span>
                  <Badge variant="outline" className="text-xs">
                    {session.message_count} messages
                  </Badge>
                </div>
                <div className="text-gray-400 text-xs">
                  {new Date(session.updated_at).toLocaleString()}
                </div>
                {session.summary && (
                  <div className="text-gray-500 text-xs pt-1">
                    {session.summary.substring(0, 100)}...
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

function CodeExecutorResponse({ result }: { result: CodeExecutorResult }) {
  const isError = result.execution_status === 'failed'

  return (
    <div className="space-y-3">
      <div className={cn(
        "flex items-center gap-2",
        isError ? "text-red-400" : "text-green-400"
      )}>
        {isError ? <XCircle className="h-4 w-4" /> : <CheckCircle className="h-4 w-4" />}
        <span className="font-semibold">
          {isError ? 'Execution Failed' : 'Execution Successful'}
        </span>
      </div>

      {result.execution_summary && (
        <div className="text-gray-300">{result.execution_summary}</div>
      )}

      {result.validation_errors && result.validation_errors.length > 0 && (
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-red-400 text-sm font-semibold">
            <AlertCircle className="h-4 w-4" />
            <span>Validation Errors:</span>
          </div>
          <ul className="space-y-1 pl-4">
            {result.validation_errors.map((error, i) => (
              <li key={i} className="text-sm text-red-300 list-disc">
                {error}
              </li>
            ))}
          </ul>
        </div>
      )}

      {result.diff_preview && (
        <DiffViewer diff={result.diff_preview} />
      )}

      {result.files_modified && result.files_modified.length > 0 && (
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-green-400 text-sm font-semibold">
            <FileText className="h-4 w-4" />
            <span>Files Modified:</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {result.files_modified.map((file, i) => (
              <Badge key={i} variant="outline" className="text-xs font-mono border-green-600 text-green-400">
                {file}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {result.command_output && (
        <div className="rounded-lg border border-gray-700 bg-gray-950 p-3">
          <div className="text-xs text-gray-400 mb-2">Command Output:</div>
          <pre className="text-xs text-gray-300 font-mono overflow-x-auto">
            {result.command_output}
          </pre>
        </div>
      )}

      {result.requires_confirmation && (
        <div className="flex items-center gap-2 text-yellow-400 text-sm">
          <AlertCircle className="h-4 w-4" />
          <span>Confirmation required: Continue? [Y/n]</span>
        </div>
      )}
    </div>
  )
}

function MessageDisplay({ message }: { message: MessageItem }) {
  const isUser = message.type === 'user'
  const isSystem = message.type === 'system'

  if (isSystem) {
    return (
      <div className="flex items-start gap-3 text-yellow-400 text-sm py-2">
        <Info className="h-4 w-4 mt-0.5 flex-shrink-0" />
        <div className="whitespace-pre-wrap">{message.content}</div>
      </div>
    )
  }

  return (
    <div className={cn("flex gap-3 py-3", isUser && "flex-row-reverse")}>
      <div className={cn(
        "flex-shrink-0 h-6 w-6 rounded flex items-center justify-center text-xs font-bold",
        isUser ? "bg-cyan-600 text-white" : "bg-green-600 text-white"
      )}>
        {isUser ? "U" : "AI"}
      </div>

      <div className={cn("flex-1 space-y-2", isUser && "text-right")}>
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <Clock className="h-3 w-3" />
          <span>{new Date(message.timestamp).toLocaleTimeString()}</span>
        </div>

        {isUser ? (
          <div className="text-cyan-300 font-mono text-sm">
            <span className="text-cyan-500">opencode &gt;</span> {message.content}
          </div>
        ) : (
          <div className="space-y-2">
            {message.isStreaming && (
              <div className="flex items-center gap-2 text-gray-400">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span className="text-xs">Thinking...</span>
              </div>
            )}

            {message.response && (
              <div>
                {message.response.status === 'error' ? (
                  <div className="text-red-400 flex items-center gap-2">
                    <XCircle className="h-4 w-4" />
                    <span>{message.response.message || 'An error occurred'}</span>
                  </div>
                ) : (
                  <>
                    {message.response.metadata?.command_type === 'explain' && (
                      <CodingAssistantResponse result={message.response.result as CodingAssistantResult} />
                    )}
                    {message.response.result.operation === 'save' && (
                      <SessionManagerResponse result={message.response.result as SessionManagerResult} />
                    )}
                    {message.response.result.operation === 'validate' && (
                      <CodeExecutorResponse result={message.response.result as CodeExecutorResult} />
                    )}
                    {!message.response.metadata?.command_type && !message.response.result.operation && (
                      <div className="text-gray-300 whitespace-pre-wrap">
                        {message.content}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function AutocompleteDropdown({
  suggestions,
  onSelect
}: {
  suggestions: string[];
  onSelect: (suggestion: string) => void
}) {
  if (suggestions.length === 0) return null

  return (
    <div className="absolute bottom-full left-0 right-0 mb-2 bg-gray-900 border border-gray-700 rounded-lg shadow-lg max-h-48 overflow-y-auto">
      {suggestions.map((suggestion, i) => (
        <button
          key={i}
          onClick={() => onSelect(suggestion)}
          className="w-full text-left px-3 py-2 text-sm text-gray-300 hover:bg-gray-800 transition-colors flex items-center gap-2 font-mono"
        >
          <ChevronRight className="h-3 w-3 text-cyan-400" />
          {suggestion}
        </button>
      ))}
    </div>
  )
}

// =============================================================================
// Main Component
// =============================================================================

export default function Home() {
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<MessageItem[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [currentSession, setCurrentSession] = useState('default-session')
  const [commandHistory, setCommandHistory] = useState<string[]>([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const [showAutocomplete, setShowAutocomplete] = useState(false)
  const [autocompleteSuggestions, setAutocompleteSuggestions] = useState<string[]>([])

  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Available commands for autocomplete
  const commands = [
    '/ask', '/explain', '/debug', '/edit',
    '/session save', '/session list', '/session load', '/session delete',
    '/apply', '/run', '/diff',
    '/help', '/clear'
  ]

  // Auto-scroll to bottom when messages update
  useEffect(() => {
    if (scrollAreaRef.current) {
      const scrollContainer = scrollAreaRef.current.querySelector('[data-radix-scroll-area-viewport]')
      if (scrollContainer) {
        scrollContainer.scrollTop = scrollContainer.scrollHeight
      }
    }
  }, [messages])

  // Update autocomplete suggestions
  useEffect(() => {
    if (input.startsWith('/')) {
      const matching = commands.filter(cmd => cmd.startsWith(input))
      setAutocompleteSuggestions(matching)
      setShowAutocomplete(matching.length > 0)
    } else {
      setShowAutocomplete(false)
    }
  }, [input])

  const handleSendMessage = async () => {
    if (!input.trim() || isLoading) return

    const trimmedInput = input.trim()

    // Handle special commands
    if (trimmedInput === '/help') {
      setMessages(prev => [...prev, {
        type: 'user',
        content: trimmedInput,
        timestamp: new Date().toISOString()
      }, {
        type: 'system',
        content: getCommandHelp(),
        timestamp: new Date().toISOString()
      }])
      setInput('')
      setCommandHistory(prev => [...prev, trimmedInput])
      return
    }

    if (trimmedInput === '/clear') {
      setMessages([])
      setInput('')
      return
    }

    // Add user message
    const userMessage: MessageItem = {
      type: 'user',
      content: trimmedInput,
      timestamp: new Date().toISOString()
    }

    setMessages(prev => [...prev, userMessage])
    setCommandHistory(prev => [...prev, trimmedInput])
    setHistoryIndex(-1)
    setInput('')

    // Add streaming indicator
    const streamingMessage: MessageItem = {
      type: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      isStreaming: true
    }
    setMessages(prev => [...prev, streamingMessage])
    setIsLoading(true)

    try {
      // Parse command and route to appropriate agent
      const { command, args, agentId } = parseCommand(trimmedInput)
      const fullMessage = args || trimmedInput

      // Call agent
      const result = await callAIAgent(fullMessage, agentId)

      // Update the streaming message with actual response
      setMessages(prev => {
        const updated = [...prev]
        const lastIndex = updated.length - 1
        updated[lastIndex] = {
          ...updated[lastIndex],
          content: result.success ? 'Response received' : 'Error occurred',
          response: result.response,
          isStreaming: false
        }
        return updated
      })

      // Update current session if session was saved
      if (result.success && result.response.result.operation === 'save') {
        const sessionResult = result.response.result as SessionManagerResult
        if (sessionResult.session_data?.session_name) {
          setCurrentSession(sessionResult.session_data.session_name)
        }
      }

    } catch (error) {
      // Update with error
      setMessages(prev => {
        const updated = [...prev]
        const lastIndex = updated.length - 1
        updated[lastIndex] = {
          ...updated[lastIndex],
          content: 'Error',
          response: {
            status: 'error',
            result: {},
            message: error instanceof Error ? error.message : 'Unknown error'
          },
          isStreaming: false
        }
        return updated
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSendMessage()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (commandHistory.length > 0) {
        const newIndex = historyIndex + 1
        if (newIndex < commandHistory.length) {
          setHistoryIndex(newIndex)
          setInput(commandHistory[commandHistory.length - 1 - newIndex])
        }
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (historyIndex > 0) {
        const newIndex = historyIndex - 1
        setHistoryIndex(newIndex)
        setInput(commandHistory[commandHistory.length - 1 - newIndex])
      } else if (historyIndex === 0) {
        setHistoryIndex(-1)
        setInput('')
      }
    } else if (e.key === 'Tab' && showAutocomplete) {
      e.preventDefault()
      if (autocompleteSuggestions.length > 0) {
        setInput(autocompleteSuggestions[0] + ' ')
        setShowAutocomplete(false)
      }
    }
  }

  const handleAutocompleteSelect = (suggestion: string) => {
    setInput(suggestion + ' ')
    setShowAutocomplete(false)
    inputRef.current?.focus()
  }

  return (
    <div className="h-screen flex flex-col bg-gray-950 text-gray-100">
      {/* Header */}
      <div className="border-b border-gray-800 bg-gray-900 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded bg-gradient-to-br from-cyan-500 to-green-500 flex items-center justify-center">
            <Terminal className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-100">Open Coding CLI</h1>
            <p className="text-xs text-gray-400">AI-Powered Development Assistant</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Badge variant="outline" className="border-green-600 text-green-400 text-xs">
              <Zap className="h-3 w-3 mr-1" />
              Ready
            </Badge>
          </div>
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-hidden">
        <ScrollArea className="h-full" ref={scrollAreaRef}>
          <div className="p-4 space-y-1 max-w-5xl mx-auto">
            {messages.length === 0 ? (
              <div className="flex items-center justify-center h-full min-h-[400px]">
                <div className="text-center space-y-4 max-w-2xl">
                  <div className="flex justify-center">
                    <div className="h-16 w-16 rounded-full bg-gradient-to-br from-cyan-500 to-green-500 flex items-center justify-center">
                      <Terminal className="h-8 w-8 text-white" />
                    </div>
                  </div>
                  <h2 className="text-2xl font-bold text-gray-100">Welcome to Open Coding CLI</h2>
                  <p className="text-gray-400">
                    Your AI-powered development assistant. Type a command or ask a question to get started.
                  </p>
                  <div className="grid grid-cols-2 gap-3 mt-6 text-left">
                    <Card className="bg-gray-900 border-gray-700 hover:border-cyan-600 transition-colors cursor-pointer">
                      <CardContent className="p-4">
                        <div className="flex items-center gap-2 text-cyan-400 mb-2">
                          <Sparkles className="h-4 w-4" />
                          <span className="text-sm font-semibold">Ask Questions</span>
                        </div>
                        <p className="text-xs text-gray-400">Get coding help, explanations, and debugging assistance</p>
                      </CardContent>
                    </Card>
                    <Card className="bg-gray-900 border-gray-700 hover:border-green-600 transition-colors cursor-pointer">
                      <CardContent className="p-4">
                        <div className="flex items-center gap-2 text-green-400 mb-2">
                          <Database className="h-4 w-4" />
                          <span className="text-sm font-semibold">Manage Sessions</span>
                        </div>
                        <p className="text-xs text-gray-400">Save and load your conversation history</p>
                      </CardContent>
                    </Card>
                    <Card className="bg-gray-900 border-gray-700 hover:border-yellow-600 transition-colors cursor-pointer">
                      <CardContent className="p-4">
                        <div className="flex items-center gap-2 text-yellow-400 mb-2">
                          <Code2 className="h-4 w-4" />
                          <span className="text-sm font-semibold">Execute Code</span>
                        </div>
                        <p className="text-xs text-gray-400">Apply changes, run commands, and preview diffs</p>
                      </CardContent>
                    </Card>
                    <Card className="bg-gray-900 border-gray-700 hover:border-purple-600 transition-colors cursor-pointer">
                      <CardContent className="p-4">
                        <div className="flex items-center gap-2 text-purple-400 mb-2">
                          <Info className="h-4 w-4" />
                          <span className="text-sm font-semibold">Get Help</span>
                        </div>
                        <p className="text-xs text-gray-400">Type /help to see all available commands</p>
                      </CardContent>
                    </Card>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-0">
                {messages.map((message, i) => (
                  <div key={i}>
                    <MessageDisplay message={message} />
                    {i < messages.length - 1 && <Separator className="my-2 bg-gray-800" />}
                  </div>
                ))}
              </div>
            )}
          </div>
        </ScrollArea>
      </div>

      {/* Input Area */}
      <div className="border-t border-gray-800 bg-gray-900 p-4">
        <div className="max-w-5xl mx-auto relative">
          {showAutocomplete && (
            <AutocompleteDropdown
              suggestions={autocompleteSuggestions}
              onSelect={handleAutocompleteSelect}
            />
          )}

          <div className="flex items-center gap-2">
            <div className="flex-1 relative">
              <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-2 text-cyan-400 font-mono text-sm pointer-events-none">
                <Terminal className="h-4 w-4" />
                <span>opencode &gt;</span>
              </div>
              <Input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type a command or question..."
                disabled={isLoading}
                className="pl-32 pr-4 h-12 bg-gray-950 border-gray-700 text-gray-100 placeholder:text-gray-500 focus:border-cyan-500 focus:ring-cyan-500 font-mono"
              />
            </div>
            <Button
              onClick={handleSendMessage}
              disabled={isLoading || !input.trim()}
              size="lg"
              className="h-12 px-6 bg-gradient-to-r from-cyan-600 to-green-600 hover:from-cyan-500 hover:to-green-500 text-white"
            >
              {isLoading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Send className="h-5 w-5" />
              )}
            </Button>
          </div>

          <div className="flex items-center gap-4 mt-2 text-xs text-gray-500">
            <div className="flex items-center gap-2">
              <ArrowUp className="h-3 w-3" />
              <ArrowDown className="h-3 w-3" />
              <span>Navigate history</span>
            </div>
            <div className="flex items-center gap-2">
              <kbd className="px-1.5 py-0.5 rounded bg-gray-800 border border-gray-700 font-mono">Tab</kbd>
              <span>Autocomplete</span>
            </div>
            <div className="flex items-center gap-2">
              <kbd className="px-1.5 py-0.5 rounded bg-gray-800 border border-gray-700 font-mono">Enter</kbd>
              <span>Send message</span>
            </div>
          </div>
        </div>
      </div>

      {/* Status Bar */}
      <StatusBar currentSession={currentSession} fileCount={messages.length} />
    </div>
  )
}
