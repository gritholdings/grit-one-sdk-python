  export const getCsrfToken = () => {
    const csrfToken = document.querySelector('[name=csrfmiddlewaretoken]') as HTMLInputElement;
    if (csrfToken?.value) {
      return csrfToken.value;
    }
    
    const cookieValue = document.cookie
      .split('; ')
      .find(row => row.startsWith('csrftoken='))
      ?.split('=')[1];
    
    return cookieValue || '';
  };