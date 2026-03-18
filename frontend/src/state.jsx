import React, {useState} from react;

function MultiTabForm() {
    const [currentTab, setCurrentTab] = useState(0);
    const tabs = ['one', 'two', 'three'];
    const click = index =>{
        setCurrentTab(index);
    }
    return()
    
};

