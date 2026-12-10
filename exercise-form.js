function toggleAddExerciseForm() {
    const formContainer = document.getElementById('add-exercise-form-container');
    const icon = document.getElementById('toggle-icon');

    if (formContainer.style.display === 'none') {
        formContainer.style.display = 'block';
        icon.textContent = '▲';
    } else {
        formContainer.style.display = 'none';
        icon.textContent = '▼';
    }
}