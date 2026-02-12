// Initialize the Monaco Editor
require.config({ paths: { 'vs': 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.44.0/min/vs' }});
require(['vs/editor/editor.main'], function() {
    // Create the editor instance
    window.editor = monaco.editor.create(document.getElementById('editor'), {
        value: [
            '# Напишите решение задачи на Python',
            '# Пример:',
            'def solve():',
            '    # Ваш код здесь',
            '    pass',
            '',
            'solve()'
        ].join('\n'),
        language: 'python',
        theme: 'vs-light',
        automaticLayout: true,
        fontSize: 14,
        scrollBeyondLastLine: false,
        minimap: {
            enabled: true
        },
        tabSize: 4,
        insertSpaces: true
    });

    // Add common VSCode shortcuts
    // Ctrl+S to run code
    window.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, function() {
        runPythonCode();
    });
    
    // Ctrl+/ to toggle comments
    window.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.US_SLASH, function() {
        window.editor.getAction('editor.action.blockComment').run();
    });
    
    // Format document
    window.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF, function() {
        window.editor.getAction('editor.action.formatDocument').run();
    });
    
    // Save the editor instance globally for later use
    window.pythonEditor = window.editor;
});

// Global variable to store problems
let allProblems = [];

// Function to load problems from JSON file
async function loadProblemsFromJSON() {
    try {
        const response = await fetch('ege_problems.json');
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const jsonData = await response.json();
        
        // Transform the loaded data to match our expected format
        allProblems = jsonData.map((problem, index) => ({
            ege_number: problem.ege_number || index + 1,
            problem_id: problem.problem_id || `PROB${index + 1}`,
            theme: problem.theme_name || problem.theme_id || 'Неизвестная тема',
            conditions: problem.condition_html || problem.conditions || 'Условие задачи',
            conditions_text: problem.condition_html ? extractProblemText(problem.condition_html) : problem.conditions || 'Условие задачи',
            answer: problem.answer || '',
            code_template: problem.code_template || '# Напишите решение здесь\n'
        }));
        
        // If we have loaded problems, initialize with the first one
        if (allProblems.length > 0) {
            currentProblemIndex = 0;
            loadProblem(currentProblemIndex);
        } else {
            // Fallback to sample problems if JSON is empty
            setupSampleProblems();
        }
    } catch (error) {
        console.error('Error loading problems from JSON:', error);
        // Fallback to sample problems if JSON loading fails
        setupSampleProblems();
    }
}

// Helper function to extract meaningful text from problem HTML
function extractProblemText(html) {
    // Create a temporary DOM element to parse the HTML
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    
    // Remove script and style elements that are not part of the problem text
    // But keep specific FIPИ functions like ShowPictureQ that render content
    const scripts = tmp.querySelectorAll('script, style');
    scripts.forEach(script => {
        const scriptText = script.textContent || script.innerText || '';
        // Only remove scripts that are not FIPИ display functions
        if (!scriptText.includes('ShowPicture') && !scriptText.includes('ShowFlash') && 
            !scriptText.includes('ShowVideo') && !scriptText.includes('setAnswer')) {
            script.remove();
        }
    });
    
    // Find the main content divs that typically contain the problem text
    // Look for common containers that hold the actual problem statement
    let problemText = '';
    
    // Try to find specific elements that usually contain the problem text
    const contentSelectors = [
        '.qtext',  // Common class for question text
        '.task-content',  // Another possible class
        '.question-text',  // Yet another possibility
        'div[id^="q"]',  // Divs with IDs starting with 'q' often contain questions
        'div.qblock',  // Question blocks
        'p',  // Paragraphs
        'div'  // Fallback to all divs
    ];
    
    for (const selector of contentSelectors) {
        const elements = tmp.querySelectorAll(selector);
        if (elements.length > 0) {
            // Combine text from all matching elements
            problemText = Array.from(elements)
                .map(el => el.textContent || el.innerText || '')
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim();
            
            // If we got substantial text, break
            if (problemText.length > 20) {
                break;
            }
        }
    }
    
    // If no specific elements were found, fall back to the entire text content
    if (!problemText) {
        problemText = tmp.textContent || tmp.innerText || '';
    }
    
    // Clean up the text
    problemText = problemText.replace(/\s+/g, ' ').trim();
    
    // Remove only the setAnswer function which is not relevant to the problem text
    problemText = problemText.replace(/setAnswer\w+\([^)]*\)\s*{[^}]*};?\s*/g, '');
    
    return problemText || 'Условие задачи';
}

// Helper function to strip HTML tags and clean content from text
function stripHtmlTags(html) {
    // Create a temporary DOM element to parse the HTML
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    
    // Remove script and style elements
    const scripts = tmp.querySelectorAll('script, style');
    scripts.forEach(script => script.remove());
    
    // Get the text content, which removes all HTML tags
    let text = tmp.textContent || tmp.innerText || '';
    
    // Clean up extra whitespace and newlines
    text = text.replace(/\s+/g, ' ').trim();
    
    // Remove specific patterns that appear in FIPИ content
    text = text.replace(/setAnswer\w+\([^)]*\)\s*{[^}]*};?\s*/g, '');
    text = text.replace(/ShowPicture\w+\([^)]*\);?\s*/g, '');
    text = text.replace(/ShowFlash\w+\([^)]*\);?\s*/g, '');
    
    return text;
}

// Setup sample problems as fallback
function setupSampleProblems() {
    allProblems = [
        {
            ege_number: 1,
            problem_id: "P001",
            theme: "Арифметические выражения",
            conditions: `Задача 1. Напишите программу, которая выводит фразу "Привет, ЕГЭ!"`,
            conditions_text: `Задача 1. Напишите программу, которая выводит фразу "Привет, ЕГЭ!"`,
            answer: "Привет, ЕГЭ!",
            code_template: `# Задача 1
print("Привет, ЕГЭ!")`
        },
        {
            ege_number: 5,
            problem_id: "P005",
            theme: "Алгоритмы с числами",
            conditions: `Задача 5. На вход алгоритма подаётся натуральное число N. Алгоритм строит по нему новое число R следующим образом.<br>1. Строится двоичная запись числа N.<br>2. К этой записи дописываются разряды по следующему правилу: если число чётное, то справа дописывается 00, если нечётное – 11.<br>Полученная таким образом запись является двоичной записью искомого числа R.<br>Например, для числа 5 будет получено 10111, а для числа 4 – 10000.<br>Укажите минимальное число N, после обработки которого с помощью этого алгоритма получается число R, большее 100.`,
            conditions_text: `Задача 5. На вход алгоритма подаётся натуральное число N. Алгоритм строит по нему новое число R следующим образом. 1. Строится двоичная запись числа N. 2. К этой записи дописываются разряды по следующему правилу: если число чётное, то справа дописывается 00, если нечётное – 11. Полученная таким образом запись является двоичной записью искомого числа R. Например, для числа 5 будет получено 10111, а для числа 4 – 10000. Укажите минимальное число N, после обработки которого с помощью этого алгоритма получается число R, большее 100.`,
            answer: "13",
            code_template: `# Задача 5
def solve():
    for n in range(1, 1000):
        binary_n = bin(n)[2:]  # Получаем двоичное представление без '0b'
        if n % 2 == 0:  # Если число четное
            r_binary = binary_n + "00"
        else:  # Если число нечетное
            r_binary = binary_n + "11"
        r = int(r_binary, 2)
        if r > 100:
            print(n)
            break

solve()`
        },
        {
            ege_number: 14,
            problem_id: "P014",
            theme: "Системы счисления",
            conditions: `Задача 14. Значение арифметического выражения: 49^7 + 7^21 – 7^7 записали в системе счисления с основанием 7. Сколько цифр «6» содержится в этой записи?`,
            conditions_text: `Задача 14. Значение арифметического выражения: 49^7 + 7^21 – 7^7 записали в системе счисления с основанием 7. Сколько цифр «6» содержится в этой записи?`,
            answer: "6",
            code_template: `# Задача 14
result = 49**7 + 7**21 - 7**7

# Переводим число в 7-ричную систему счисления
def to_base_7(n):
    if n == 0:
        return "0"
    digits = []
    while n:
        digits.append(int(n % 7))
        n //= 7
    return ''.join(str(x) for x in digits[::-1])

base_7_result = to_base_7(result)
count_of_6 = base_7_result.count('6')
print(count_of_6)`
        }
    ];
    
    // Initialize with the first sample problem
    currentProblemIndex = 0;
    loadProblem(currentProblemIndex);
}

// Update the loadProblem function to use allProblems instead of sampleProblems
function loadProblem(index) {
    if (allProblems.length === 0) {
        setupSampleProblems();
        return;
    }
    
    const problem = allProblems[index];
    document.getElementById('ege-number').textContent = problem.ege_number;
    document.getElementById('problem-id').textContent = problem.problem_id || '-';
    document.getElementById('problem-theme').textContent = problem.theme || '-';
    document.getElementById('conditions').innerHTML = problem.conditions;
    
    // Set the code template in the editor
    if (window.editor) {
        window.editor.setValue(problem.code_template || '');
    }
    
    // Update navigation buttons
    updateNavigationButtons();
}

// Current problem index
let currentProblemIndex = 0;

// Navigation between problems (for future enhancement)
function nextProblem() {
    if (currentProblemIndex < allProblems.length - 1) {
        currentProblemIndex++;
        loadProblem(currentProblemIndex);
        resetCode();
    }
}

function prevProblem() {
    if (currentProblemIndex > 0) {
        currentProblemIndex--;
        loadProblem(currentProblemIndex);
        resetCode();
    }
}

// Update navigation buttons based on current problem index
function updateNavigationButtons() {
    const prevBtn = document.getElementById('prev-problem');
    const nextBtn = document.getElementById('next-problem');
    
    prevBtn.disabled = currentProblemIndex === 0;
    nextBtn.disabled = currentProblemIndex === allProblems.length - 1;
}

// Run button event listener
document.getElementById('run-code').addEventListener('click', runPythonCode);

// Submit answer button event listener
document.getElementById('submit-answer').addEventListener('click', submitAnswer);

// Reset code button event listener
document.getElementById('reset-code').addEventListener('click', resetCode);

// Previous problem button event listener
document.getElementById('prev-problem').addEventListener('click', function() {
    if (currentProblemIndex > 0) {
        currentProblemIndex--;
        loadProblem(currentProblemIndex);
    }
});

// Next problem button event listener
document.getElementById('next-problem').addEventListener('click', function() {
    if (currentProblemIndex < allProblems.length - 1) {
        currentProblemIndex++;
        loadProblem(currentProblemIndex);
    }
});

// Load the first problem when the page loads
window.addEventListener('load', function() {
    loadProblemsFromJSON();  // This will load from JSON or fallback to sample problems
});

function runPythonCode() {
    // Get the code from the editor
    const code = window.editor.getValue();
    
    // Clear previous output
    document.getElementById('output').textContent = '';
    
    // Configure Skulpt
    Sk.pre = "output";
    Sk.configure({
        output: function(text) {
            // Append the output to the output element
            const outputElement = document.getElementById('output');
            outputElement.textContent += text;
        },
        read: builtinRead,
        __future__: Sk.python3
    });
    
    // Run the Python code
    try {
        Sk.misceval.asyncToPromise(function() {
            return Sk.importMainWithBody("<stdin>", false, code, true);
        }).then(function(mod) {
            console.log('Python code executed successfully');
        }).catch(function(err) {
            // Handle runtime errors
            const outputElement = document.getElementById('output');
            outputElement.textContent += '\nОшибка выполнения: ' + err.toString();
        });
    } catch (error) {
        // Handle compilation errors
        document.getElementById('output').textContent = 'Ошибка компиляции: ' + error.toString();
    }
}

// Helper function for Skulpt to read built-in modules
function builtinRead(x) {
    if (Sk.builtinFiles === undefined || Sk.builtinFiles["files"][x] === undefined)
        throw "File not found: '" + x + "'";
    return Sk.builtinFiles["files"][x];
}

function submitAnswer() {
    const answerInput = document.getElementById('answer-input');
    const userAnswer = answerInput.value.trim();
    const correctAnswer = allProblems[currentProblemIndex].answer;
    
    if (userAnswer === '') {
        alert('Пожалуйста, введите ответ');
        return;
    }
    
    if (userAnswer === correctAnswer) {
        alert('Правильно!');
    } else {
        // Also try to run the code to see if the output matches
        const code = window.editor.getValue();
        runCodeAndCheckOutput(code, userAnswer, correctAnswer);
    }
}

// Function to run code and check if output matches expected answer
function runCodeAndCheckOutput(code, userAnswer, correctAnswer) {
    // Configure Skulpt for temporary execution to check output
    let programOutput = '';
    
    Sk.pre = "temp_output";
    Sk.configure({
        output: function(text) {
            programOutput += text;
        },
        read: builtinRead,
        __future__: Sk.python3
    });
    
    try {
        Sk.misceval.asyncToPromise(function() {
            return Sk.importMainWithBody("<stdin>", false, code, true);
        }).then(function(mod) {
            // Clean up the output to compare with the answer
            const cleanedOutput = programOutput.trim();
            
            if (cleanedOutput === userAnswer) {
                if (userAnswer === correctAnswer) {
                    alert('Правильно! Ваш код вывел правильный ответ.');
                } else {
                    alert(`Ваш код вывел: ${cleanedOutput}\nНо правильный ответ: ${correctAnswer}`);
                }
            } else {
                alert(`Ваш код вывел: ${cleanedOutput}\nА вы ввели: ${userAnswer}\nПравильный ответ: ${correctAnswer}`);
            }
        }).catch(function(err) {
            alert('Ошибка выполнения кода: ' + err.toString());
        });
    } catch (error) {
        alert('Ошибка компиляции кода: ' + error.toString());
    }
}

function resetCode() {
    // Reset to default template
    window.editor.setValue([
        '# Напишите решение задачи на Python',
        '# Пример:',
        'def solve():',
        '    # Ваш код здесь',
        '    pass',
        '',
        'solve()'
    ].join('\n'));
}

// Navigation between problems (for future enhancement)
function nextProblem() {
    if (currentProblemIndex < allProblems.length - 1) {
        currentProblemIndex++;
        loadProblem(currentProblemIndex);
        resetCode();
    }
}

function prevProblem() {
    if (currentProblemIndex > 0) {
        currentProblemIndex--;
        loadProblem(currentProblemIndex);
        resetCode();
    }
}